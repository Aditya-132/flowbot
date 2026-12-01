const test = require("node:test");
const assert = require("node:assert/strict");
const { contactInfo, cleanVars, VAR_KEY_LIMIT, VAR_VALUE_LIMIT } = require("../variables");

test("simulator conversations show phone = 'simulator' in one shared row", () => {
  assert.deepEqual(contactInfo("simulator", "simulator"), { contact: "simulator", phone: "simulator" });
  assert.deepEqual(contactInfo("simulator", "anything-else"), { contact: "simulator", phone: "simulator" });
});

test("website-widget visitors have no phone (null)", () => {
  assert.deepEqual(contactInfo("widget", "web:abc12345"), { contact: "web:abc12345", phone: null });
});

test("provider addresses are normalised to a bare number", () => {
  assert.equal(contactInfo("twilio", "whatsapp:+919876543210").phone, "+919876543210");
  assert.equal(contactInfo("green", "919876543210@c.us").phone, "919876543210");
  assert.equal(contactInfo("whapi", "919876543210@s.whatsapp.net").phone, "919876543210");
  assert.equal(contactInfo("meta", "919876543210").phone, "919876543210");
  // the raw sender stays the row key so the same person always lands in the same row
  assert.equal(contactInfo("green", "919876543210@c.us").contact, "919876543210@c.us");
});

test("an empty sender gives phone null, not an empty string", () => {
  assert.equal(contactInfo("meta", "").phone, null);
});

test("cleanVars keeps strings and numbers, drops objects/null/undefined", () => {
  const { clean, count } = cleanVars({ name: "Ravi", age: 31, nested: { a: 1 }, gone: null, nope: undefined });
  assert.deepEqual(clean, { name: "Ravi", age: "31" });
  assert.equal(count, 2);
});

test("cleanVars bounds key count and value size", () => {
  const many = {};
  for (let i = 0; i < VAR_KEY_LIMIT + 30; i++) many["k" + i] = "v";
  assert.equal(Object.keys(cleanVars(many).clean).length, VAR_KEY_LIMIT);
  assert.equal(cleanVars({ big: "x".repeat(VAR_VALUE_LIMIT + 500) }).clean.big.length, VAR_VALUE_LIMIT);
});

test("cleanVars tolerates missing input", () => {
  assert.deepEqual(cleanVars(undefined), { clean: {}, count: 0 });
});

test("engine-internal variables (menu choice, handoff flag, *_error) never reach the data table", () => {
  const { clean, count } = cleanVars({
    name: "Ravi", email: "r@x.com", choice: "Talk to a human", menu_choice: "Talk to a human",
    handoff: "true", email_error: "bad email", language: "Hindi", tags: "vip",
  });
  assert.deepEqual(clean, { name: "Ravi", email: "r@x.com", language: "Hindi", tags: "vip" });
  assert.equal(count, 4);
});

const { flowFields, displayName, cleanProfileName, orderColumns } = require("../variables");

test("flowFields lists Collect Info variables in canvas order, including fixed-name blocks and Block Lab asks", () => {
  const nodes = [
    { id: "c", type: "collect_email", x: 300, y: 100, config: {} },
    { id: "a", type: "collect", x: 100, y: 0, config: { field: "name" } },
    { id: "b", type: "collect_number", x: 100, y: 50, config: { field: "guests" } },
    { id: "d", type: "collect_phone", x: 100, y: 100, config: {} },
    { id: "e", type: "custom", x: 0, y: 200, config: { steps: [{ kind: "say" }, { kind: "ask", field: "city" }] } },
    { id: "f", type: "text", x: 0, y: 300, config: {} },
    { id: "g", type: "collect", x: 0, y: 400, config: { field: "choice" } },
  ];
  assert.deepEqual(flowFields(nodes), ["name", "guests", "phone", "email", "city"]);
  assert.deepEqual(flowFields(undefined), []);
});

test("displayName prefers the name typed into the bot, then the WhatsApp profile name", () => {
  assert.equal(displayName("Ravi 😎", { name: "Ravi Kumar" }), "Ravi Kumar");
  assert.equal(displayName("Ravi 😎", { full_name: "R Kumar" }), "R Kumar");
  assert.equal(displayName("Ravi 😎", {}), "Ravi 😎");
  assert.equal(displayName(null, { name: "  " }), null);
});

test("cleanProfileName trims, strips control chars and bounds length", () => {
  assert.equal(cleanProfileName("  Ravi\u200b  "), "Ravi");
  assert.equal(cleanProfileName(""), null);
  assert.equal(cleanProfileName(undefined), null);
  assert.equal(cleanProfileName("x".repeat(200)).length, 80);
});

test("orderColumns is exactly the owner's fields, in canvas order, with nothing extra from stored data", () => {
  const nodes = [
    { type: "collect", x: 0, y: 0, config: { field: "name" } },
    { type: "collect_email", x: 0, y: 10, config: {} },
    { type: "set_variable", x: 0, y: 20, config: { field: "plan" } },
    { type: "save_note", x: 0, y: 30, config: {} },
    { type: "csat", x: 0, y: 40, config: {} },
    { type: "custom", x: 0, y: 50, config: { steps: [{ kind: "ask", field: "city" }, { kind: "set", field: "source" }, { kind: "say" }] } },
  ];
  assert.deepEqual(orderColumns(nodes), ["name", "email", "plan", "note", "rating", "city", "source"]);
  assert.deepEqual(orderColumns([]), []);
});

test("providers hand over the customer's profile name", () => {
  const meta = require("../meta"), green = require("../green"), whapi = require("../whapi"), whinta = require("../whinta");
  const value = { contacts: [{ wa_id: "919876543210", profile: { name: "Ravi" } }], messages: [{ from: "919876543210", id: "m1", text: { body: "hi" } }] };
  assert.equal(meta.extractIncoming({ entry: [{ changes: [{ value }] }] }).name, "Ravi");
  assert.equal(whinta.extractIncoming({ data: { data: { value } } }).name, "Ravi");
  assert.equal(green.extractIncoming({ typeWebhook: "incomingMessageReceived", idMessage: "1", senderData: { chatId: "919876543210@c.us", senderName: "Ravi" }, messageData: { textMessageData: { textMessage: "hi" } } }).name, "Ravi");
  assert.equal(whapi.extractIncoming({ messages: [{ id: "1", chat_id: "919876543210@s.whatsapp.net", from_name: "Ravi", text: { body: "hi" } }] }).name, "Ravi");
});

test("a name given in the same turn a Goodbye block clears the chat still reaches the data table", async () => {
  const { handleMessage } = require("../engine");
  const { takeFinalVars } = require("../variables");
  const flow = {
    nodes: [
      { id: "w", type: "welcome", config: { message: "Hi" } },
      { id: "c", type: "collect", config: { field: "name", question: "Please share your name:" } },
      { id: "g", type: "goodbye", config: { message: "Thanks {name}! Our team will reach out shortly." } },
    ],
    edges: [{ id: "e1", from: "w", fromPort: 0, to: "c" }, { id: "e2", from: "c", fromPort: 0, to: "g" }],
  };
  const session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session);
  assert.deepEqual(takeFinalVars(session), {});
  const replies = await handleMessage(flow, "Adit", session);
  assert.ok(replies.some((r) => r.includes("Thanks Adit!")));
  assert.deepEqual(session.vars, {}); // the conversation itself is still reset
  assert.deepEqual(takeFinalVars(session), { name: "Adit" }); // but the data row gets the value
  assert.equal("carryVars" in session, false); // and nothing extra is persisted with the session
});
