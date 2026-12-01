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
