const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sys = require("../system-messages");
const { handleMessage } = require("../engine");

const flow = (systemMessages) => ({
  id: "wording-test",
  systemMessages,
  nodes: [
    { id: "welcome", type: "welcome", config: { message: "Hi" } },
    { id: "menu", type: "menu", config: { question: "Kya chahiye?", options: ["Products", "Support"] } },
    { id: "bye", type: "goodbye", config: { message: "Bye" } },
  ],
  edges: [
    { from: "welcome", fromPort: 0, to: "menu" },
    { from: "menu", fromPort: 0, to: "bye" },
    { from: "menu", fromPort: 1, to: "bye" },
  ],
});

test("every default has an editor row, and every editor row has a default", () => {
  const grouped = sys.GROUPS.flatMap((g) => g.keys);
  assert.equal(new Set(grouped).size, grouped.length, "a key is listed in two groups");
  for (const key of Object.keys(sys.DEFAULTS)) assert.ok(grouped.includes(key), `${key} has no editor row`);
  for (const key of grouped) assert.ok(key in sys.DEFAULTS, `${key} has no default`);
});

test("every sys() key the engine asks for exists — a typo would send the customer an empty line", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "engine.js"), "utf8");
  const keys = [...source.matchAll(/\bsys\(\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 25, `expected the engine to use many keys, found ${keys.length}`);
  for (const key of new Set(keys)) assert.ok(key in sys.DEFAULTS, `engine.js asks for unknown key ${key}`);
});

test("every hint points at a key that exists", () => {
  for (const key of Object.keys(sys.HINTS)) assert.ok(key in sys.DEFAULTS, `hint for unknown key ${key}`);
});

test("sanitize keeps known keys only, trimmed and bounded", () => {
  const clean = sys.sanitize({
    "menu.needNumber": "  Number bhejiye  ",
    "menu.notAKey": "ignored",
    "cart.empty": "x".repeat(sys.MAX_LENGTH + 50),
  });
  assert.deepEqual(Object.keys(clean).sort(), ["cart.empty", "menu.needNumber"]);
  assert.equal(clean["menu.needNumber"], "Number bhejiye");
  assert.equal(clean["cart.empty"].length, sys.MAX_LENGTH);
});

test("a blank value or the English default itself is stored as no override", () => {
  assert.deepEqual(sys.sanitize({ "cart.empty": "   " }), {});
  assert.deepEqual(sys.sanitize({ "cart.empty": sys.DEFAULTS["cart.empty"] }), {});
  assert.deepEqual(sys.sanitize(null), {});
  assert.deepEqual(sys.sanitize(["cart.empty"]), {});
});

test("resolver falls back to English for anything the owner left alone", () => {
  const ask = sys.resolver({ systemMessages: { "menu.needNumber": "Number bhejiye" } });
  assert.equal(ask("menu.needNumber"), "Number bhejiye");
  assert.equal(ask("cart.empty"), sys.DEFAULTS["cart.empty"]);
  assert.equal(ask("nothing.like.this"), "");
});

test("a Hindi bot stays Hindi when the customer sends something unexpected", async () => {
  const hindi = flow({
    "menu.replyWithNumber": "Number bhej dijiye.",
    "menu.notUnderstood": "Samajh nahi aaya.",
    "menu.needNumber": "Kripya 1 ya 2 bhejiye.",
  });
  const session = { state: null, vars: {} };
  let replies = await handleMessage(hindi, "hi", session);
  assert.match(replies.join("\n"), /Number bhej dijiye\./);
  assert.doesNotMatch(replies.join("\n"), /Reply with a number/);

  replies = await handleMessage(hindi, "kuch bhi", session);
  const text = replies.join("\n");
  assert.match(text, /Samajh nahi aaya\./);
  assert.match(text, /Number bhej dijiye\./);
  assert.doesNotMatch(text, /didn't catch that|Reply with a number/);
});

test("a bot with no overrides speaks exactly as it did before this feature", async () => {
  const session = { state: null, vars: {} };
  await handleMessage(flow(undefined), "hi", session);
  const replies = await handleMessage(flow(undefined), "kuch bhi", session);
  const text = replies.join("\n");
  assert.match(text, /Sorry, I didn't catch that\./);
  assert.match(text, /Reply with a number\./);
});

// The phone validator used to reach for wording that module scope did not have.
test("an ask step's phone and number checks answer in the owner's wording", async () => {
  const asking = {
    id: "ask-test",
    systemMessages: { "collect.invalidPhoneAsk": "Poora number bhejiye.", "collect.invalidNumber": "Sirf number bhejiye." },
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Hi" } },
      { id: "steps", type: "custom", config: { steps: [
        { kind: "ask", question: "Number?", validate: "phone", field: "phone" },
        { kind: "ask", question: "Kitne?", validate: "number", field: "qty" },
      ] } },
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "steps" }],
  };
  const session = { state: null, vars: {} };
  await handleMessage(asking, "hi", session);
  assert.deepEqual(await handleMessage(asking, "abcd", session), ["Poora number bhejiye."]);
  await handleMessage(asking, "9876543210", session);
  assert.deepEqual(await handleMessage(asking, "bahut saare", session), ["Sirf number bhejiye."]);
});

test("the cart speaks the owner's language down to its title and empty line", async () => {
  const shop = {
    id: "cart-wording",
    systemMessages: { "cart.title": "🛒 Aapki tokri", "cart.whatNext": "Aage kya karna hai?" },
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Hi" } },
      { id: "cart", type: "cart", config: { currency: "₹" } },
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "cart" }],
  };
  const session = { state: null, vars: {}, miniStoreCart: [{ key: "a:0", name: "Chai", price: 40, quantity: 2, currency: "₹" }] };
  const replies = await handleMessage(shop, "hi", session);
  const text = replies.join("\n");
  assert.match(text, /🛒 Aapki tokri/);
  assert.match(text, /Aage kya karna hai\?/);
  assert.doesNotMatch(text, /Your cart|What would you like to do/);
});
