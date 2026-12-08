const test = require("node:test");
const assert = require("node:assert/strict");
const { activeNode, interpretVoiceIntent } = require("../voice-intent");

test("activeNode resolves normal and auto-collect engine states", () => {
  const flow = { nodes: [{ id: "menu-1", type: "menu" }, { id: "collect-1", type: "collect" }] };
  assert.equal(activeNode(flow, "menu-1").id, "menu-1");
  assert.equal(activeNode(flow, "ask|collect-1|size").id, "collect-1");
  assert.equal(activeNode(flow, "order|collect-1|select").id, "collect-1");
  assert.equal(activeNode(flow, "ai_shop|menu-1|chat").id, "menu-1");
  assert.equal(activeNode(flow, "mini_store|collect-1|quantity").id, "collect-1");
  assert.equal(activeNode(flow, "mini_cart|menu-1|action").id, "menu-1");
  assert.equal(activeNode(flow, null), null);
});

test("voice intent maps Hinglish to configured choice and extracts bounded variables", async (t) => {
  const oldKey = process.env.GROQ_API_KEY;
  const oldFetch = global.fetch;
  process.env.GROQ_API_KEY = "test-key";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.model, "openai/gpt-oss-120b");
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
      normalizedText: "Shirts",
      variables: { color: "red", size: "medium", quantity: 2, apiKey: "must-not-save", invented: "no" },
      clarification: null,
      requiresConfirmation: false,
    }) } }] }) };
  };
  t.after(() => { global.fetch = oldFetch; if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey; });
  const flow = { nodes: [{ id: "m1", type: "menu", config: { options: ["Shirts", "Shoes"] } }] };
  const result = await interpretVoiceIntent(flow, { state: "m1", vars: {} }, "red colour ki medium shirt chahiye");
  assert.equal(result.normalizedText, "Shirts");
  assert.deepEqual(result.variables, { color: "red", size: "medium", quantity: "2" });
  assert.equal(result.clarification, null);
});

test("voice intent returns clarification without inventing a route", async (t) => {
  const oldKey = process.env.GROQ_API_KEY;
  const oldFetch = global.fetch;
  process.env.GROQ_API_KEY = "test-key";
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
    normalizedText: "Need help",
    variables: {},
    clarification: "Which product do you mean?",
    requiresConfirmation: false,
  }) } }] }) });
  t.after(() => { global.fetch = oldFetch; if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey; });
  const result = await interpretVoiceIntent({ nodes: [] }, { state: null, vars: {} }, "I want that one");
  assert.equal(result.clarification, "Which product do you mean?");
});
