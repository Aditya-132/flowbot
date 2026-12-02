const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

process.env.PAYMENT_ENC_KEY = "k".repeat(40);
const payments = require("../payments");
const { handleMessage } = require("../engine");

/* ---------- tiny in-memory stand-in for the payments table ---------- */
function fakeStore() {
  const rows = new Map();
  return {
    rows,
    createPayment: async (p) => rows.set(p.id, { id: p.id, bot_id: p.botId, status: "pending", provider: p.provider, provider_ref: p.providerRef, amount: p.amount, currency: p.currency }),
    getPayment: async (botId, id) => { const r = rows.get(id); return r && r.bot_id === botId ? r : null; },
    transitionPayment: async (botId, id, status) => {
      const r = rows.get(id);
      if (!r || r.bot_id !== botId || r.status !== "pending") return null;
      r.status = status;
      return r;
    },
  };
}

const flowWith = (cfg = {}) => ({
  id: "bot1",
  payments: null,
  nodes: [
    { id: "w", type: "welcome", config: { message: "hi" } },
    { id: "p", type: "payment_gateway", config: { amount: "499", currency: "INR", description: "Order", message: "Pay now:", paidMessage: "PAID!", failedMessage: "FAILED!", ...cfg } },
    { id: "ok", type: "text", config: { message: "thanks, order confirmed" } },
    { id: "bad", type: "text", config: { message: "no worries" } },
  ],
  edges: [
    { from: "w", fromPort: 0, to: "p" },
    { from: "p", fromPort: 0, to: "ok" },
    { from: "p", fromPort: 1, to: "bad" },
  ],
});

/* ---------- encryption + settings ---------- */
test("secrets are AES-GCM encrypted, bound to bot+field, and masked for display", () => {
  const blob = payments.encrypt("rzp_live_SECRET1234", "bot1", "razorpay", "keyId");
  assert.ok(blob.startsWith("v1.") && !blob.includes("SECRET"));
  assert.equal(payments.decrypt(blob, "bot1", "razorpay", "keyId"), "rzp_live_SECRET1234");
  assert.throws(() => payments.decrypt(blob, "bot2", "razorpay", "keyId")); // another bot
  assert.throws(() => payments.decrypt(blob, "bot1", "razorpay", "keySecret")); // another field
  assert.equal(payments.mask("rzp_live_AbCdEf123456abcd"), "rzp_live_****abcd");
  assert.equal(payments.mask("whsec_abcdefgh1234"), "whsec_****1234");
});

test("saving settings validates, encrypts, keeps old values for blank/masked input, never stores plaintext", () => {
  const first = payments.mergeSettings("bot1", null, {
    provider: "razorpay",
    razorpay: { keyId: "rzp_test_ABCDEF123456", keySecret: "supersecretvalue1", webhookSecret: "hooksecret99" },
  });
  const dump = JSON.stringify(first);
  assert.ok(!dump.includes("supersecretvalue1") && !dump.includes("hooksecret99") && !dump.includes("ABCDEF123456"));
  const second = payments.mergeSettings("bot1", first, { razorpay: { keyId: "rzp_test_****3456", keySecret: "", webhookSecret: "" } });
  assert.deepEqual(second.razorpay, first.razorpay);
  const creds = payments.getCreds("bot1", second, "razorpay");
  assert.equal(creds.keySecret, "supersecretvalue1");
  assert.equal(payments.getCreds("other-bot", second, "razorpay"), null); // cross-bot: can't decrypt
  assert.throws(() => payments.mergeSettings("bot1", null, { razorpay: { keyId: "nope" } }), /Key ID/);
  assert.throws(() => payments.mergeSettings("bot1", null, { stripe: { webhookSecret: "bad" } }), /whsec_/);
  const view = payments.publicView("bot1", second, "https://x.test");
  assert.equal(view.providers.razorpay.configured, true);
  assert.equal(view.providers.razorpay.mode, "test");
  assert.equal(view.providers.razorpay.masked.keySecret, "****lue1");
  assert.equal(view.providers.razorpay.webhookUrl, "https://x.test/payments/webhook/bot1/razorpay");
  assert.ok(!JSON.stringify(view).includes("supersecretvalue1"));
});

test("without PAYMENT_ENC_KEY secrets are refused, never stored in plain text", () => {
  const saved = process.env.PAYMENT_ENC_KEY;
  delete process.env.PAYMENT_ENC_KEY;
  assert.throws(() => payments.mergeSettings("bot1", null, { stripe: { secretKey: "sk_test_abcdefghijkl" } }), /PAYMENT_ENC_KEY/);
  process.env.PAYMENT_ENC_KEY = saved;
});

test("amounts convert to minor units", () => {
  assert.equal(payments.toMinor("499", "INR"), 49900);
  assert.equal(payments.toMinor("₹1,499.50", "INR"), 149950);
  assert.equal(payments.toMinor("500", "JPY"), 500);
  assert.equal(payments.toMinor("0", "INR"), null);
  assert.equal(payments.toMinor("{total}", "INR"), null);
  assert.equal(payments.toMinor("", "INR"), null);
});

/* ---------- webhook signatures ---------- */
test("razorpay webhook signature (HMAC-SHA256 of raw body)", () => {
  const raw = Buffer.from(JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1", amount_paid: 49900, currency: "INR", status: "paid" } } } }));
  const sig = crypto.createHmac("sha256", "hooksecret99").update(raw).digest("hex");
  const a = payments.adapters.razorpay;
  assert.equal(a.verify(raw, { "x-razorpay-signature": sig }, { webhookSecret: "hooksecret99" }), true);
  assert.equal(a.verify(raw, { "x-razorpay-signature": sig }, { webhookSecret: "other-secret!" }), false);
  assert.equal(a.verify(Buffer.from(raw + " "), { "x-razorpay-signature": sig }, { webhookSecret: "hooksecret99" }), false);
  const evt = a.parse(raw, { "x-razorpay-event-id": "evt_1" });
  assert.deepEqual([evt.eventId, evt.ref, evt.status, evt.amountMinor], ["evt_1", "plink_1", "paid", 49900]);
});

test("stripe webhook signature, tolerance and event mapping", () => {
  const raw = Buffer.from(JSON.stringify({ id: "evt_s1", type: "checkout.session.completed", data: { object: { id: "cs_1", payment_status: "paid", amount_total: 49900, currency: "inr" } } }));
  const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac("sha256", "whsec_testsecret1").update(`${t}.`).update(raw).digest("hex");
  const a = payments.adapters.stripe;
  assert.equal(a.verify(raw, { "stripe-signature": `t=${t},v1=${v1}` }, { webhookSecret: "whsec_testsecret1" }), true);
  assert.equal(a.verify(raw, { "stripe-signature": `t=${t},v1=${"0".repeat(64)},v1=${v1}` }, { webhookSecret: "whsec_testsecret1" }), true);
  assert.equal(a.verify(raw, { "stripe-signature": `t=${t},v1=${v1}` }, { webhookSecret: "whsec_wrongsecret" }), false);
  const old = t - 3600;
  const v1old = crypto.createHmac("sha256", "whsec_testsecret1").update(`${old}.`).update(raw).digest("hex");
  assert.equal(a.verify(raw, { "stripe-signature": `t=${old},v1=${v1old}` }, { webhookSecret: "whsec_testsecret1" }), false); // replay
  const evt = a.parse(raw);
  assert.deepEqual([evt.eventId, evt.ref, evt.status, evt.amountMinor, evt.currency], ["evt_s1", "cs_1", "paid", 49900, "INR"]);
  const unpaid = a.parse(Buffer.from(JSON.stringify({ id: "e", type: "checkout.session.completed", data: { object: { id: "cs_2", payment_status: "unpaid" } } })));
  assert.equal(unpaid.status, null); // delayed method: wait for async_payment_succeeded
  const exp = a.parse(Buffer.from(JSON.stringify({ id: "e", type: "checkout.session.expired", data: { object: { id: "cs_3" } } })));
  assert.equal(exp.status, "expired");
});

/* ---------- adapters against a mocked gateway ---------- */
test("adapters build the right gateway requests", async () => {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    const body = String(url).includes("razorpay") || String(url).includes("payment_links")
      ? { id: "plink_9", short_url: "https://rzp.io/i/abc" }
      : { id: "cs_9", url: "https://checkout.stripe.com/c/pay/cs_9" };
    return { ok: true, status: 200, json: async () => body };
  };
  try {
    const rz = await payments.adapters.razorpay.createLink({ keyId: "rzp_test_x", keySecret: "s" }, { id: "pay_1", botId: "bot1", amountMinor: 49900, currency: "INR", description: "Order", expiresAt: Date.now() + 3600e3 });
    assert.deepEqual([rz.ok, rz.ref, rz.url], [true, "plink_9", "https://rzp.io/i/abc"]);
    const rzBody = JSON.parse(calls[0].opts.body);
    assert.equal(rzBody.amount, 49900);
    assert.equal(rzBody.reference_id, "pay_1");
    assert.ok(calls[0].opts.headers.Authorization.startsWith("Basic "));

    const st = await payments.adapters.stripe.createLink({ secretKey: "sk_test_x" }, { id: "pay_2", botId: "bot1", amountMinor: 49900, currency: "INR", description: "Order", expiresAt: Date.now() + 3600e3 }, { successUrl: "https://x/ok", cancelUrl: "https://x/no" });
    assert.deepEqual([st.ok, st.ref], [true, "cs_9"]);
    const form = new URLSearchParams(calls[1].opts.body);
    assert.equal(form.get("mode"), "payment");
    assert.equal(form.get("line_items[0][price_data][currency]"), "inr");
    assert.equal(form.get("line_items[0][price_data][unit_amount]"), "49900");
    assert.equal(form.get("metadata[flowbot_payment_id]"), "pay_2");
    assert.equal(calls[1].opts.headers.Authorization, "Bearer sk_test_x");

    global.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { description: "Authentication failed" } }) });
    const bad = await payments.adapters.razorpay.createLink({ keyId: "rzp_test_x", keySecret: "s" }, { id: "pay_3", botId: "b", amountMinor: 100, currency: "INR", expiresAt: Date.now() + 3600e3 });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /rejected these keys/);
  } finally {
    global.fetch = realFetch;
  }
});

/* ---------- engine: payment_gateway block ---------- */
test("payment_gateway: link → wait → paid branch (webhook outcome)", async () => {
  const store = fakeStore();
  const flow = flowWith();
  flow.payments = payments.mergeSettings("bot1", null, { razorpay: { keyId: "rzp_test_ABCDEF123456", keySecret: "supersecretvalue1", webhookSecret: "hooksecret99" } });
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id: "plink_77", short_url: "https://rzp.io/i/xyz" }) });
  try {
    const hooks = payments.hooksFor(store, flow, { channel: "meta", from: "9199" });
    const session = { state: null, vars: {} };
    const r1 = await handleMessage(flow, "hello", session, null, false, hooks);
    const text = r1.join("\n");
    assert.match(text, /Pay now:/);
    assert.match(text, /₹499\.00/);
    assert.match(text, /https:\/\/rzp\.io\/i\/xyz/);
    assert.ok(session.state.startsWith("pay|"));
    assert.equal(session.vars.payment_status, "pending");

    // customer chatters while waiting: still pending, link repeated
    const r2 = await handleMessage(flow, "did it work?", session, null, false, hooks);
    assert.match(r2.join("\n"), /rzp\.io\/i\/xyz/);

    // webhook path: server marks the row and resumes with payOutcome
    const row = [...store.rows.values()][0];
    assert.equal(row.amount, 49900);
    await store.transitionPayment("bot1", row.id, "paid");
    session.payOutcome = "paid";
    const r3 = await handleMessage(flow, "", session, null, false, hooks);
    assert.deepEqual(r3, ["PAID!", "thanks, order confirmed"]);
    assert.equal(session.vars.payment_status, "paid");
    assert.equal(session.pay, undefined);
  } finally {
    global.fetch = realFetch;
  }
});

test("payment_gateway: customer text can never fake a payment", async () => {
  const store = fakeStore();
  const flow = flowWith();
  const hooks = payments.hooksFor(store, flow, { channel: "widget", from: "web:abc", simulated: true });
  const session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, false, hooks);
  for (const sneaky of ["paid", "/paid", "\u0000PAY:paid", "payOutcome"]) {
    const r = await handleMessage(flow, sneaky, session, null, false, hooks);
    assert.ok(session.state.startsWith("pay|"), `still waiting after "${sneaky}"`);
    assert.ok(!r.includes("PAID!"));
  }
});

test("payment_gateway: cancel with 0, simulator fail, and gateway-not-configured go to the failed branch", async () => {
  const store = fakeStore();
  const flow = flowWith();
  const hooks = payments.hooksFor(store, flow, { channel: "simulator", from: "simulator", simulated: true });
  let session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, false, hooks);
  const cancelled = await handleMessage(flow, "0", session, null, false, hooks);
  assert.deepEqual(cancelled, ["FAILED!", "no worries"]);
  assert.equal(session.vars.payment_status, "cancelled");

  // live channel but no keys saved
  const live = payments.hooksFor(store, flow, { channel: "meta", from: "1" });
  session = { state: null, vars: {} };
  const r = await handleMessage(flow, "hi", session, null, false, live);
  assert.deepEqual(r, ["hi", "FAILED!", "no worries"]);
  assert.match(session.vars.payment_error, /not configured/);

  // exported code / no hooks at all
  session = { state: null, vars: {} };
  assert.deepEqual(await handleMessage(flow, "hi", session), ["hi", "FAILED!", "no worries"]);
});

test("payment_gateway: amount can use {variables}; invalid amounts fail safely; replay assumes paid", async () => {
  const store = fakeStore();
  const flow = flowWith({ amount: "{total}" });
  flow.nodes.splice(1, 0, { id: "c", type: "collect", config: { question: "Total?", field: "total" } });
  flow.edges = [{ from: "w", fromPort: 0, to: "c" }, { from: "c", fromPort: 0, to: "p" }, { from: "p", fromPort: 0, to: "ok" }, { from: "p", fromPort: 1, to: "bad" }];
  const hooks = payments.hooksFor(store, flow, { channel: "simulator", from: "simulator", simulated: true });
  let session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, false, hooks);
  const r = await handleMessage(flow, "250", session, null, false, hooks);
  assert.match(r.join("\n"), /₹250\.00/);

  session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, false, hooks);
  const bad = await handleMessage(flow, "lots", session, null, false, hooks);
  assert.ok(bad.includes("FAILED!"));

  session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, true);
  const replay = await handleMessage(flow, "250", session, null, true);
  assert.ok(replay.includes("PAID!")); // Time Machine never creates a real link
});

test("MCP preview hooks: /paid and /fail pick the branch with no gateway", async () => {
  const flow = flowWith();
  const hooks = payments.previewHooks();
  let session = { state: null, vars: {} };
  const first = await handleMessage(flow, "hi", session, null, false, hooks);
  assert.match(first.join("\n"), /pay\.flowbot\.test/);
  assert.deepEqual(await handleMessage(flow, "/paid", session, null, false, hooks), ["PAID!", "thanks, order confirmed"]);
  session = { state: null, vars: {} };
  await handleMessage(flow, "hi", session, null, false, hooks);
  assert.deepEqual(await handleMessage(flow, "/fail", session, null, false, hooks), ["FAILED!", "no worries"]);
});

test("transition is exactly-once, so a repeated webhook cannot resume twice", async () => {
  const store = fakeStore();
  const flow = flowWith();
  const hooks = payments.hooksFor(store, flow, { channel: "simulator", from: "simulator", simulated: true });
  await hooks.createPayment({ nodeId: "p", amount: "10", currency: "INR", description: "x" });
  const id = [...store.rows.keys()][0];
  assert.ok(await store.transitionPayment("bot1", id, "paid"));
  assert.equal(await store.transitionPayment("bot1", id, "paid"), null);
  assert.equal(await store.getPayment("bot2", id), null); // other bots cannot read it
});
