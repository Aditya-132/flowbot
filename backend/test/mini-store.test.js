const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

const flow = {
  id: "mini-store-test",
  nodes: [
    { id: "welcome", type: "welcome", config: { message: "Welcome" } },
    { id: "watches", type: "store_catalog", config: { title: "Watches", currency: "₹", products: [{ name: "Classic Watch", price: 1000, image: "https://res.cloudinary.com/demo/image/upload/watch.jpg", specifications: "Steel", description: "Daily wear" }] } },
    { id: "shoes", type: "store_catalog", config: { title: "Shoes", currency: "₹", products: [{ name: "Runner", price: 500, specifications: "Mesh", description: "Lightweight" }] } },
    { id: "cart", type: "cart", config: { title: "Your cart", currency: "₹", checkoutMessage: "Order received." } },
    { id: "done", type: "goodbye", config: { message: "Goodbye" } },
  ],
  edges: [
    { from: "welcome", fromPort: 0, to: "watches" },
    { from: "watches", fromPort: 0, to: "shoes" },
    { from: "shoes", fromPort: 0, to: "cart" },
  ],
};

test("Store Catalog adds quantities from multiple catalog blocks to one customer cart", async () => {
  const session = { state: null, vars: {} };
  let replies = await handleMessage(flow, "hi", session);
  assert.match(replies.join("\n"), /Add to Cart 1/);
  assert.ok(replies.some((reply) => reply.startsWith("\u0000MEDIA:")), "the product image is attached to its card");
  const cardMenus = replies.filter((reply) => reply.startsWith("\u2063MENU:"));
  assert.equal(cardMenus.length, 1, "only the product Add to Cart action is shown");
  assert.deepEqual(JSON.parse(cardMenus[0].slice("\u2063MENU:".length)).options, ["Add to Cart 1"]);
  assert.equal(session.state, "mini_store|watches|select");

  replies = await handleMessage(flow, "Add to Cart 1", session);
  assert.match(replies.join("\n"), /How many Classic Watch/);
  replies = await handleMessage(flow, "2", session);
  assert.equal(session.miniStoreCart.length, 1);
  assert.equal(session.miniStoreCart[0].quantity, 2);
  assert.equal(session.state, "mini_store|watches|after_add");
  assert.ok(replies.some((reply) => reply.includes("Add more from this section")));
  replies = await handleMessage(flow, "Next section", session);
  assert.equal(session.state, "mini_store|shoes|select");

  await handleMessage(flow, "Add to Cart 1", session);
  await handleMessage(flow, "3", session);
  assert.equal(session.miniStoreCart.length, 2);
  assert.deepEqual(session.miniStoreCart.map((line) => line.quantity), [2, 3]);
  assert.equal(session.state, "mini_store|shoes|after_add");
  replies = await handleMessage(flow, "View cart", session);
  assert.equal(session.state, "mini_cart|cart|action");
  assert.match(replies.join("\n"), /Classic Watch/);
});

test("Cart supports quantity updates, removal and checkout summary", async () => {
  const session = { state: "mini_cart|cart|action", vars: {}, miniStoreCart: [
    { key: "watches:0", name: "Classic Watch", price: 1000, quantity: 2, currency: "₹" },
    { key: "shoes:0", name: "Runner", price: 500, quantity: 1, currency: "₹" },
  ] };
  let replies = await handleMessage(flow, "Remove item", session);
  assert.match(replies.join("\n"), /Classic Watch/);
  replies = await handleMessage(flow, "1", session);
  assert.match(replies.join("\n"), /New quantity/);
  await handleMessage(flow, "0", session);
  assert.equal(session.miniStoreCart.length, 1);
  replies = await handleMessage(flow, "Checkout", session);
  assert.match(replies.join("\n"), /Total: ₹500/);
  assert.equal(session.miniStoreCart.length, 0);
  assert.equal(session.vars.total, 500);
});

test("Store Catalog lets customers add multiple products without re-rendering the section", async () => {
  const multiFlow = {
    ...flow,
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "catalog", type: "store_catalog", config: { title: "Accessories", products: [
        { name: "Watch", price: 1000 },
        { name: "Wallet", price: 500 },
      ] } },
      flow.nodes.find((node) => node.id === "cart"),
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "catalog" },
      { from: "catalog", fromPort: 0, to: "cart" },
    ],
  };
  const session = { state: null, vars: {} };
  let replies = await handleMessage(multiFlow, "hi", session);
  assert.match(replies.join("\\n"), /Add to Cart 2/);
  await handleMessage(multiFlow, "Add to Cart 1", session);
  await handleMessage(multiFlow, "2", session);
  replies = await handleMessage(multiFlow, "Add more from this section", session);
  assert.equal(session.state, "mini_store|catalog|select");
  assert.match(replies.join("\\n"), /Choose another product/);
  await handleMessage(multiFlow, "Add to Cart 2", session);
  await handleMessage(multiFlow, "1", session);
  assert.deepEqual(session.miniStoreCart.map((item) => item.name), ["Watch", "Wallet"]);
  assert.equal(session.state, "mini_store|catalog|after_add");
  replies = await handleMessage(multiFlow, "View cart", session);
  assert.equal(session.state, "mini_cart|cart|action");
  assert.match(replies.join("\\n"), /Wallet/);
});
