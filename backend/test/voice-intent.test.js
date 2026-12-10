const test = require("node:test");
const assert = require("node:assert/strict");
const { activeNode, interpretVoiceIntent, stateInstructions } = require("../voice-intent");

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

test("state instructions teach exact Mini Store and cart inputs", () => {
  const flow = { nodes: [{ id: "store", type: "store_catalog", config: { products: [
    { name: "Red Shirt", specifications: "Medium, cotton" },
    { name: "Blue Shirt", specifications: "Large, cotton" },
  ] } }] };
  const node = flow.nodes[0];
  const select = stateInstructions(flow, { state: "mini_store|store|select" }, node);
  assert.match(select, /Add to Cart 1/);
  assert.match(select, /Red Shirt/);
  const quantity = stateInstructions(flow, { state: "mini_store|store|quantity" }, node);
  assert.match(quantity, /integer quantity/);
  const afterAdd = stateInstructions(flow, { state: "mini_store|store|after_add" }, node);
  assert.match(afterAdd, /Add more from this section/);
  const cart = stateInstructions(flow, { state: "mini_cart|cart|action" }, { type: "cart", config: {} });
  assert.match(cart, /Checkout/);
});

test("voice intent maps Hinglish to configured choice and extracts bounded variables", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  const oldFetch = global.fetch;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.model, "sarvam-105b");
    assert.match(body.messages[0].content, /semantic understanding, not keyword matching/i);
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
      normalizedText: "Shirts",
      variables: { color: "red", size: "medium", quantity: 2, apiKey: "must-not-save", invented: "no" },
      clarification: null,
      requiresConfirmation: false,
      confidence: 0.97,
    }) } }] }) };
  };
  t.after(() => { global.fetch = oldFetch; if (oldKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = oldKey; });
  const flow = { nodes: [{ id: "m1", type: "menu", config: { options: ["Shirts", "Shoes"] } }] };
  const result = await interpretVoiceIntent(flow, { state: "m1", vars: {} }, "red colour ki medium shirt chahiye");
  assert.equal(result.normalizedText, "Shirts");
  assert.deepEqual(result.variables, { color: "red", size: "medium", quantity: "2" });
  assert.equal(result.clarification, null);
  assert.equal(result.confidence, 0.97);
});

test("low-confidence voice intent asks instead of guessing", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  const oldFetch = global.fetch;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
    normalizedText: "Checkout",
    variables: { quantity: 10 },
    clarification: null,
    requiresConfirmation: false,
    confidence: 0.31,
  }) } }] }) });
  t.after(() => { global.fetch = oldFetch; if (oldKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = oldKey; });
  const result = await interpretVoiceIntent({ nodes: [] }, { state: null, vars: {} }, "maybe do something");
  assert.equal(result.clarification, "Sorry, I didn't understand that clearly. Could you say it another way?");
  assert.deepEqual(result.variables, {});
});

test("voice intent returns model clarification without inventing a route", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  const oldFetch = global.fetch;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
    normalizedText: "Need help",
    variables: {},
    clarification: "Which product do you mean?",
    requiresConfirmation: false,
    confidence: 0.4,
  }) } }] }) });
  t.after(() => { global.fetch = oldFetch; if (oldKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = oldKey; });
  const result = await interpretVoiceIntent({ nodes: [] }, { state: null, vars: {} }, "I want that one");
  assert.equal(result.clarification, "Which product do you mean?");
});
