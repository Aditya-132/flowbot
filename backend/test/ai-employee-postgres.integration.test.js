const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const enabled = Boolean(process.env.DATABASE_URL && process.env.RUN_POSTGRES_INTEGRATION === "1");
let store;
let botId;
const nodeId = "employee-integration-test";

before(async () => {
  if (!enabled) return;
  store = require("../store");
  await store.ready();
  botId = `it-${process.pid}-${Date.now()}`;
  await store.pool.query(
    "INSERT INTO flows (id,name,nodes,edges,provider,active) VALUES ($1,$2,$3::jsonb,$4::jsonb,'meta',false)",
    [botId, "AI Employee integration test", JSON.stringify([{ id: nodeId, type: "ai_employee", config: {} }]), "[]"]
  );
});

after(async () => {
  if (!enabled || !store) return;
  if (botId) await store.pool.query("DELETE FROM flows WHERE id=$1", [botId]);
  await store.pool.end();
});

test("PostgreSQL Learning Center requires staff approval and supports edits/retirement", { skip: !enabled }, async () => {
  const question = "Do you have an appointment available on Sunday?";
  const first = await store.recordAiEmployeeLearningQuestion(botId, nodeId, question);
  const repeated = await store.recordAiEmployeeLearningQuestion(botId, nodeId, question.toLowerCase());
  assert.equal(first.id, repeated.id, "repeated questions should be grouped");
  assert.equal(Number(repeated.occurrences), 2);

  assert.deepEqual(await store.searchAiEmployeeVerifiedKnowledge(botId, nodeId, "appointment Sunday"), []);
  const queue = await store.listAiEmployeeLearningQuestions(botId, nodeId);
  assert.equal(queue.length, 1);

  const approved = await store.approveAiEmployeeLearningQuestion(botId, nodeId, first.id, "Sunday appointments are available from 10 AM to 2 PM.");
  assert.ok(approved.id);
  assert.equal((await store.listAiEmployeeLearningQuestions(botId, nodeId)).length, 0);
  assert.equal((await store.searchAiEmployeeVerifiedKnowledge(botId, nodeId, "appointment Sunday")).length, 1);

  const edited = await store.updateAiEmployeeVerifiedKnowledge(botId, nodeId, approved.id, "Sunday appointments are available from 11 AM to 1 PM.");
  assert.match(edited.answer, /11 AM/);
  assert.equal(await store.retireAiEmployeeVerifiedKnowledge(botId, nodeId, approved.id), true);
  assert.deepEqual(await store.searchAiEmployeeVerifiedKnowledge(botId, nodeId, "appointment Sunday"), []);
});

test("PostgreSQL WhatsApp-style reschedule writes serialize conflicts and preserve the old booking", { skip: !enabled }, async () => {
  const create = (contact, date, time, status = "confirmed") => store.saveAiEmployeeRecord({
    botId, nodeId, contact, phone: contact, channel: "whatsapp",
    data: { appointmentDate: date, appointmentTime: time, status },
  });
  const concurrent = await Promise.all([
    create("wa-customer-a", "2030-06-10", "10:00"),
    create("wa-customer-b", "2030-06-10", "10:00"),
  ]);
  assert.equal(concurrent.filter(row => row?.conflict).length, 1);
  assert.equal(concurrent.filter(row => row && !row.conflict).length, 1);

  const booking = concurrent.find(row => row && !row.conflict);
  const other = await create("wa-customer-c", "2030-06-10", "11:00");
  assert.ok(other && !other.conflict);

  const rejectedMove = await store.saveAiEmployeeRecord({
    botId, nodeId, contact: booking.contact, phone: booking.phone, channel: "whatsapp",
    recordId: booking.id, data: { appointmentTime: "11:00" },
  });
  assert.deepEqual(rejectedMove, { conflict: true });
  const unchanged = (await store.listAiEmployeeRecords(botId, nodeId, 50, booking.contact))[0];
  assert.equal(unchanged.data.appointmentTime, "10:00");

  const rescheduled = await store.saveAiEmployeeRecord({
    botId, nodeId, contact: booking.contact, phone: booking.phone, channel: "whatsapp",
    recordId: booking.id, data: { appointmentTime: "12:00" },
  });
  assert.equal(rescheduled.data.appointmentTime, "12:00");

  await store.saveAiEmployeeRecord({
    botId, nodeId, contact: "wa-customer-cancelled", phone: "wa-customer-cancelled", channel: "whatsapp",
    data: { appointmentDate: "2030-06-11", appointmentTime: "09:00", status: "cancelled" },
  });
  const replacement = await create("wa-customer-d", "2030-06-11", "09:00");
  assert.ok(replacement && !replacement.conflict, "cancelled bookings must release their slot");
});
