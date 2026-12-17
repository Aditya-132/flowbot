const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../ai-sales");
const { handleMessage } = require("../engine");

const CTRL = "\u0000";
const MENU = "\u2063MENU:";

const flow = () => ({
  id: "sales-actions",
  nodes: [
    { id: "w", type: "welcome", config: { message: "Hi" } },
    { id: "sales", type: "ai_sales_employee", config: { context: "You sell knitwear.", errorMessage: "Sorry.",
      captureInstructions: "Save what they ordered." } },
    { id: "shop", type: "store_catalog", config: { title: "Knitwear", currency: "₹", products: [
      { name: "Fair Isle Crew Sweater", price: 2699, stock: 20, specifications: "Lambswool · Navy",
        image: "https://images.example.com/fair-isle.jpg" },
      { name: "Quilted Gilet — Olive", price: 3499, stock: 8, specifications: "Recycled fill",
        image: "https://images.example.com/gilet.jpg" },
      { name: "Tartan Wool Scarf — Red", price: 1299, stock: 40, specifications: "Lambswool",
        image: "https://images.example.com/scarf.jpg" },
    ] } },
  ],
  edges: [{ from: "w", fromPort: 0, to: "sales" }],
});

/** The memory hooks the server supplies; without them the envelope path is skipped. */
function hooksWith(saved) {
  return {
    getAiEmployeeMemory: async () => ({
      settings: { enabled: true, captureInstructions: "Save what they ordered.", tone: "friendly" },
      records: [], conversationMemory: null,
    }),
    saveAiEmployeeMemory: async (nodeId, action) => { saved.push(action); return { id: "rec1" }; },
    saveAiEmployeeConversationMemory: async () => true,
  };
}

/** One turn where the model answers with an envelope. */
async function turn(session, text, envelope, saved = []) {
  const realFetch = global.fetch;
  const realKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let prompt = "";
  global.fetch = async (url, options) => {
    prompt = JSON.parse(options.body).messages[0].content;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(envelope) } }] }) };
  };
  try {
    const replies = await handleMessage(flow(), text, session, null, false, hooksWith(saved));
    return { replies, prompt };
  } finally {
    global.fetch = realFetch;
    if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey;
  }
}

const media = (replies) => replies
  .filter((reply) => reply.startsWith(`${CTRL}MEDIA:`))
  .map((reply) => JSON.parse(reply.slice(`${CTRL}MEDIA:`.length)));
const cardName = (photo) => photo.caption.split("\n")[0].replace(/^🛍️\s*/, "");
const menus = (replies) => replies
  .filter((reply) => reply.startsWith(MENU))
  .map((reply) => JSON.parse(reply.slice(MENU.length)));

test("the employee is told it has a sales tool, and what it may not do with it", async () => {
  const session = { state: "sales", vars: {} };
  const { prompt } = await turn(session, "hello", { reply: "Hi!", salesAction: null });
  assert.match(prompt, /salesAction: null or object/);
  assert.match(prompt, /Use exact names from your catalogue/);
  assert.match(prompt, /never state a total yourself/);
});

test("it chooses what to show, and those are the cards that go out", async () => {
  const session = { state: "sales", vars: {} };
  const { replies } = await turn(session, "something warm", {
    reply: "Two that would suit him:",
    salesAction: { show: ["Tartan Wool Scarf — Red", "Fair Isle Crew Sweater"] },
  });
  assert.deepEqual(media(replies).map(cardName),
    ["Tartan Wool Scarf — Red", "Fair Isle Crew Sweater"], "its order, not the catalogue's");
  assert.equal(menus(replies).length, 2, "each card still carries its own button");
});

test("a product it invented is dropped rather than shown", async () => {
  const session = { state: "sales", vars: {} };
  const { replies } = await turn(session, "anything in cashmere?", {
    reply: "Here you go:",
    salesAction: { show: ["Cashmere Cloud Jumper", "Fair Isle Crew Sweater"] },
  });
  assert.deepEqual(media(replies).map(cardName), ["Fair Isle Crew Sweater"]);
});

test("it fills the cart on the customer's words, at the catalogue's prices", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "add the gilet, two of them", {
    reply: "Two gilets, done.",
    salesAction: { add: [{ product: "Quilted Gilet — Olive", quantity: 2 }] },
  });
  assert.equal(session.miniStoreCart.length, 1);
  assert.equal(session.miniStoreCart[0].quantity, 2);
  assert.equal(session.miniStoreCart[0].price, 3499, "the price comes from the catalogue");
});

test("a price the model tries to set is ignored", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "add the scarf for 99 rupees", {
    reply: "Added.",
    salesAction: { add: [{ product: "Tartan Wool Scarf — Red", quantity: 1, price: 99 }] },
  });
  assert.equal(session.miniStoreCart[0].price, 1299);
});

test("it can take something back out again", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "add both", { reply: "Done.", salesAction: { add: ["Quilted Gilet — Olive", "Tartan Wool Scarf — Red"] } });
  assert.equal(session.miniStoreCart.length, 2);
  await turn(session, "actually drop the scarf", { reply: "Removed.", salesAction: { remove: ["Tartan Wool Scarf — Red"] } });
  assert.deepEqual(session.miniStoreCart.map((line) => line.name), ["Quilted Gilet — Olive"]);
});

test("checkout writes the order and empties the cart", async () => {
  const saved = [];
  const session = { state: "sales", vars: {} };
  await turn(session, "add the sweater", { reply: "Done.", salesAction: { add: ["Fair Isle Crew Sweater"] } }, saved);
  await turn(session, "that's it, order it", { reply: "Order placed!", salesAction: { checkout: true } }, saved);
  assert.equal(saved.length, 1, "exactly one record, written by the engine");
  assert.equal(saved[0].action, "create");
  assert.equal(saved[0].data.order, "1 × Fair Isle Crew Sweater");
  assert.equal(saved[0].data.order_total, "₹2699.00");
  assert.deepEqual(session.miniStoreCart, [], "the cart is spent");
});

test("checkout on an empty cart places nothing", async () => {
  const saved = [];
  const session = { state: "sales", vars: {} };
  await turn(session, "order it", { reply: "There is nothing in your cart yet.", salesAction: { checkout: true } }, saved);
  assert.deepEqual(saved, []);
});

test("a turn that uses no tool still shows what the reply names", async () => {
  const session = { state: "sales", vars: {} };
  const { replies } = await turn(session, "ideas?", { reply: "The Fair Isle Crew Sweater is lovely.", salesAction: null });
  assert.equal(media(replies).length, 1, "the fallback still reads the reply for names");
});

test("the cart it built is the cart it is handed back next turn", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "add the gilet", { reply: "Done.", salesAction: { add: ["Quilted Gilet — Olive"] } });
  const { prompt } = await turn(session, "what's in my bag?", { reply: "One gilet." });
  assert.match(prompt, /1 × Quilted Gilet — Olive · ₹3499/);
  assert.match(prompt, /Total: ₹3499\.00/);
});

test("a typed instruction is honoured once, by the tool, not twice", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "show me shirts", { reply: "Here:", salesAction: { show: ["Fair Isle Crew Sweater"] } });
  // The words would also match the engine's own matcher; only the tool must act.
  await turn(session, "add 3 fair isle crew sweaters", {
    reply: "Three, done.",
    salesAction: { add: [{ product: "Fair Isle Crew Sweater", quantity: 3 }] },
  });
  assert.equal(session.miniStoreCart.length, 1);
  assert.equal(session.miniStoreCart[0].quantity, 3, "not four");
});

test("a tapped button is still the engine's to read", async () => {
  const session = { state: "sales", vars: {} };
  await turn(session, "show me shirts", { reply: "Here:", salesAction: { show: ["Quilted Gilet — Olive"] } });
  await turn(session, "Add to Cart 1", { reply: "In the bag." });
  assert.equal(session.miniStoreCart[0].name, "Quilted Gilet — Olive");
  assert.equal(session.miniStoreCart[0].quantity, 1);
});
