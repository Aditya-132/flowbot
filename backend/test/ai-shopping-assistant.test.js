const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

const flow = {
  id: "ai-shopping-test",
  nodes: [
    { id: "welcome", type: "welcome", config: { message: "Welcome" } },
    { id: "assistant", type: "ai_shopping_assistant", config: {
      greeting: "Tell me what you need.",
      context: "Recommend matching products."
    } },
    { id: "watches", type: "store_catalog", config: { title: "Watches", currency: "₹", products: [
      { name: "Classic Watch", price: 1999, specifications: "Water resistant", description: "Daily wear", image: "" }
    ] } },
    { id: "shoes", type: "store_catalog", config: { title: "Shoes", currency: "₹", products: [
      { name: "Runner Shoes", price: 2499, specifications: "Lightweight mesh", description: "Running shoes", image: "" }
    ] } },
    { id: "cart", type: "cart", config: { title: "Your cart", currency: "₹", checkoutMessage: "Order ready." } },
  ],
  edges: [
    { from: "welcome", fromPort: 0, to: "assistant" },
    { from: "assistant", fromPort: 0, to: "cart" },
  ],
};

test("AI Shopping Assistant recommends only configured catalog products and adds them to shared cart", async () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /Classic Watch/);
    assert.match(body.messages[0].content, /Runner Shoes/);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        reply: "These running shoes match your budget.",
        productIndexes: [1]
      }) } }] })
    };
  };
  try {
    const session = { state: null, vars: {} };
    let replies = await handleMessage(flow, "Hi", session);
    assert.match(replies.join("\n"), /Tell me what you need/);
    assert.equal(session.state, "ai_shop|assistant|chat");

    replies = await handleMessage(flow, "Show running shoes under ₹3000", session);
    assert.match(replies.join("\n"), /These running shoes match your budget/);
    assert.match(replies.join("\n"), /Runner Shoes/);
    assert.doesNotMatch(replies.join("\n"), /Classic Watch/);
    assert.equal(session.state, "ai_shop|assistant|select");

    replies = await handleMessage(flow, "Add 1", session);
    assert.match(replies.join("\n"), /How many Runner Shoes/);
    replies = await handleMessage(flow, "2", session);
    assert.match(replies.join("\n"), /Added 2 × Runner Shoes/);
    assert.equal(session.miniStoreCart.length, 1);
    assert.equal(session.miniStoreCart[0].name, "Runner Shoes");
    assert.equal(session.miniStoreCart[0].quantity, 2);
    assert.equal(session.state, "ai_shop|assistant|after_add");

    replies = await handleMessage(flow, "View cart", session);
    assert.match(replies.join("\n"), /Runner Shoes × 2/);
    assert.equal(session.state, "mini_cart|cart|action");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Shopping Assistant can recommend more than three products across catalog blocks", async () => {
  const manyProductsFlow = structuredClone(flow);
  for (let i = 3; i <= 6; i++) {
    manyProductsFlow.nodes.push({
      id: `extra-${i}`,
      type: "store_catalog",
      config: { title: "More products", currency: "₹", products: [
        { name: `Extra Product ${i}`, price: 1000 + i, specifications: "", description: "", image: "" }
      ] }
    });
  }
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /Extra Product 6/);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        reply: "Here are all matching options.",
        productIndexes: [0, 1, 2, 3, 4, 5]
      }) } }] })
    };
  };
  try {
    const session = { state: "ai_shop|assistant|chat", vars: {} };
    const replies = await handleMessage(manyProductsFlow, "Show me products", session);
    const output = replies.join("\\n");
    assert.match(output, /Extra Product 6/);
    assert.equal(session.aiShopMatches.length, 6);
    assert.equal(session.state, "ai_shop|assistant|select");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Shopping Assistant can find more products and continue the configured flow", async () => {
  const findMoreSession = { state: "ai_shop|assistant|after_add", vars: {}, miniStoreCart: [] };
  let replies = await handleMessage(flow, "Find more products", findMoreSession);
  assert.equal(findMoreSession.state, "ai_shop|assistant|chat");
  assert.match(replies.join("\n"), /What else are you looking for/);

  const continueSession = {
    state: "ai_shop|assistant|after_add", vars: {},
    miniStoreCart: [{ key: "watches:0", name: "Classic Watch", price: 1999, quantity: 1, currency: "₹" }]
  };
  replies = await handleMessage(flow, "Finish shopping", continueSession);
  assert.match(replies.join("\n"), /Classic Watch × 1/);
  assert.equal(continueSession.state, "mini_cart|cart|action");

  const stopSession = {
    state: "ai_shop|assistant|chat", vars: {},
    miniStoreCart: [{ key: "shoes:0", name: "Runner Shoes", price: 2499, quantity: 2, currency: "₹" }]
  };
  replies = await handleMessage(flow, "done", stopSession);
  assert.match(replies.join("\n"), /Runner Shoes × 2/);
  assert.equal(stopSession.state, "mini_cart|cart|action");
});

test("AI Shopping Assistant renders every product in image-details-button order", async () => {
  const orderedFlow = structuredClone(flow);
  orderedFlow.nodes.find((node) => node.id === "watches").config.products[0].image = "https://cdn.example.com/watch.jpg";
  orderedFlow.nodes.find((node) => node.id === "watches").config.products[0].description = "Classic everyday style";
  orderedFlow.nodes.find((node) => node.id === "shoes").config.products[0].image = "https://cdn.example.com/shoes.jpg";
  orderedFlow.nodes.find((node) => node.id === "shoes").config.products[0].description = "Made for running";
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({
      reply: "Here are the matching products.",
      productIndexes: [0, 1]
    }) } }] })
  });
  try {
    const session = { state: "ai_shop|assistant|chat", vars: {} };
    const replies = await handleMessage(orderedFlow, "Show me products", session);
    const output = replies.join("\\n");
    const watchImage = output.indexOf("https://cdn.example.com/watch.jpg");
    const watchDescription = output.indexOf("Classic everyday style");
    const watchButton = output.indexOf("Add 1 to Cart");
    const shoesImage = output.indexOf("https://cdn.example.com/shoes.jpg");
    const shoesDescription = output.indexOf("Made for running");
    const shoesButton = output.indexOf("Add 2 to Cart");
    assert.ok(watchImage >= 0 && watchImage < watchDescription && watchDescription < watchButton);
    assert.ok(watchButton < shoesImage && shoesImage < shoesDescription && shoesDescription < shoesButton);
    assert.match(output, /Specifications: Water resistant/);
    assert.match(output, /Specifications: Lightweight mesh/);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});
