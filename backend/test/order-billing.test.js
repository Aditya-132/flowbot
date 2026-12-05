const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

test("Order & Billing collects multiple products and generates an itemised total", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      {
        id: "order",
        type: "order_billing",
        config: {
          prompt: "Choose an item:",
          quantityPrompt: "How many {item_name}?",
          continuePrompt: "Add another? 1 yes, 2 bill",
          billTitle: "Your bill",
          currency: "₹",
          items: [
            { name: "Burger", price: 100 },
            { name: "Pizza", price: 250 },
          ],
        },
      },
      { id: "done", type: "text", config: { message: "Saved total: {total}" } },
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "order" },
      { from: "order", fromPort: 0, to: "done" },
    ],
  };
  const session = { vars: {}, state: null };
  const send = (message) => handleMessage(flow, message, session, [], true);

  assert.match((await send("hello")).join("\n"), /1\. Burger/);
  assert.match((await send("1")).join("\n"), /How many Burger/);
  assert.match((await send("2")).join("\n"), /add another/i);
  assert.match((await send("1")).join("\n"), /1\. Burger/);
  assert.match((await send("2")).join("\n"), /How many Pizza/);
  assert.match((await send("3")).join("\n"), /add another/i);
  const finalReply = (await send("2")).join("\n");

  assert.match(finalReply, /Burger × 2/);
  assert.match(finalReply, /Pizza × 3/);
  assert.match(finalReply, /Total: ₹950/);
  assert.equal(session.vars.total, 950);
  assert.equal(session.vars.items_count, 2);
  assert.match(session.vars.item_list, /Burger × 2/);
  assert.match(session.vars.bill, /Total: ₹950/);
  assert.equal(session.vars.total, 950);
});


test("Multiple connected Order & Billing blocks share one cart and generate one combined bill", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      {
        id: "food",
        type: "order_billing",
        config: {
          listName: "Food",
          continuePrompt: "Add food or continue?",
          items: [{ name: "Pizza", price: 200 }, { name: "Burger", price: 100 }],
        },
      },
      {
        id: "drinks",
        type: "order_billing",
        config: {
          listName: "Drinks",
          continuePrompt: "Add drinks or finish?",
          billTitle: "Combined bill",
          items: [{ name: "Juice", price: 60 }, { name: "Coke", price: 40 }],
        },
      },
      { id: "done", type: "text", config: { message: "Order total: {total}" } },
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "food" },
      { from: "food", fromPort: 0, to: "drinks" },
      { from: "drinks", fromPort: 0, to: "done" },
    ],
  };
  const session = { vars: {}, state: null };
  const send = (message) => handleMessage(flow, message, session, [], true);

  assert.match((await send("hello")).join("\n"), /Pizza/);
  assert.match((await send("1")).join("\n"), /How many Pizza/);
  assert.match((await send("2")).join("\n"), /Add food or continue/);
  assert.match((await send("2")).join("\n"), /Juice/);
  assert.match((await send("1")).join("\n"), /How many Juice/);
  assert.match((await send("3")).join("\n"), /Add drinks or finish/);
  const finalReply = (await send("2")).join("\n");

  assert.match(finalReply, /Food — Pizza × 2/);
  assert.match(finalReply, /Drinks — Juice × 3/);
  assert.match(finalReply, /Total: ₹580/);
  assert.equal(session.vars.total, 580);
  assert.equal(session.vars.items_count, 2);
  assert.match(session.vars.item_list, /Food — Pizza/);
  assert.match(session.vars.item_list, /Drinks — Juice/);
  assert.match(finalReply, /Order total: 580/);
  assert.equal(session.orderBilling, null);
});

test("Global Variables stores alphabet text by default and validates integer values", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "vars", type: "global_variables", config: { variables: [
        { name: "customer_name", value: "Asha" },
        { name: "quantity", type: "integer", value: 4 },
        { name: "invalid_integer", type: "integer", value: "4.5" },
      ], message: "Saved {customer_name}" } },
      { id: "done", type: "text", config: { message: "{customer_name} ordered {quantity}" } },
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "vars" },
      { from: "vars", fromPort: 0, to: "done" },
    ],
  };
  const session = { vars: {}, state: null };
  const reply = (await handleMessage(flow, "hello", session, [], true)).join("\n");
  assert.match(reply, /Saved Asha/);
  assert.match(reply, /Asha ordered 4/);
  assert.equal(session.vars.customer_name, "Asha");
  assert.equal(session.vars.quantity, 4);
  assert.equal(session.vars.invalid_integer, undefined);
});

test("Math Operations supports addition, subtraction, multiplication and variable operands", async () => {
  for (const [operation, expected] of [["addition", 15], ["subtraction", 5], ["multiplication", 50]]) {
    const flow = {
      nodes: [
        { id: "welcome", type: "welcome", config: { message: "Welcome" } },
        { id: "vars", type: "global_variables", config: { variables: [
          { name: "price", type: "integer", value: 10 },
          { name: "qty", type: "integer", value: 5 },
        ] } },
        { id: "math", type: "math_operations", config: { operation, left: "{price}", right: "{qty}", saveAs: "computed", message: "Computed {computed}" } },
        { id: "done", type: "text", config: { message: "Final {computed}" } },
      ],
      edges: [
        { from: "welcome", fromPort: 0, to: "vars" },
        { from: "vars", fromPort: 0, to: "math" },
        { from: "math", fromPort: 0, to: "done" },
      ],
    };
    const session = { vars: {}, state: null };
    const reply = (await handleMessage(flow, "hello", session, [], true)).join("\n");
    assert.equal(session.vars.computed, expected);
    assert.match(reply, new RegExp("Final " + expected));
  }
});


test("One Order & Billing block routes lists from Add items and allows repeated products", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "route", type: "set_variable", config: { field: "order_list", value: "Food", message: "" } },
      {
        id: "order",
        type: "order_billing",
        config: {
          entryListVariable: "order_list",
          continuePrompt: "What would you like to do next?",
          lists: [
            { id: "food", name: "Food", items: [{ name: "Burger", price: 100 }, { name: "Pizza", price: 200 }] },
            { id: "drinks", name: "Drinks", items: [{ name: "Juice", price: 50 }] },
          ],
        },
      },
      { id: "done", type: "text", config: { message: "Final total: {total}" } },
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "route" },
      { from: "route", fromPort: 0, to: "order" },
      { from: "order", fromPort: 0, to: "done" },
    ],
  };
  const session = { vars: {}, state: null };
  const send = (message) => handleMessage(flow, message, session, [], true);

  assert.match((await send("hello")).join("\n"), /Burger/);
  assert.match((await send("1")).join("\n"), /How many Burger/);
  const actions = (await send("1")).join("\n");
  assert.ok(actions.startsWith("\u2063MENU:"));
  assert.deepEqual(JSON.parse(actions.slice("\u2063MENU:".length)).options, ["Add items", "Generate bill"]);
  const categories = (await send("Add items")).join("\n");
  assert.ok(categories.startsWith("\u2063MENU:"));
  assert.deepEqual(JSON.parse(categories.slice("\u2063MENU:".length)).options, ["Food", "Drinks"]);
  assert.match((await send("Drinks")).join("\n"), /Juice/);
  assert.match((await send("1")).join("\n"), /How many Juice/);
  assert.ok((await send("2")).join("\n").startsWith("\u2063MENU:"));
  assert.ok((await send("Add items")).join("\n").startsWith("\u2063MENU:"));
  assert.match((await send("Food")).join("\n"), /Burger/);
  assert.match((await send("1")).join("\n"), /How many Burger/);
  assert.ok((await send("1")).join("\n").startsWith("\u2063MENU:"));
  const bill = (await send("Generate bill")).join("\n");
  assert.match(bill, /Food — Burger × 2/);
  assert.match(bill, /Drinks — Juice × 2/);
  assert.match(bill, /Total: ₹300/);
  assert.equal(session.vars.total, 300);
  assert.equal(session.vars.items_count, 2);
  assert.equal(session.vars.order_list, undefined);
  assert.match(session.vars.item_list, /Drinks — Juice/);
  assert.match(session.vars.bill, /Total: ₹300/);
});

test("Order & Billing shows clickable categories when no direct list is routed", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "order", type: "order_billing", config: {
        lists: [
          { id: "food", name: "Food", items: [{ name: "Burger", price: 100 }] },
          { id: "drinks", name: "Drinks", items: [{ name: "Juice", price: 50 }] },
        ],
      } },
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "order" }],
  };
  const session = { vars: {}, state: null };
  const send = (message) => handleMessage(flow, message, session, [], true);

  const categories = (await send("hello")).join("\n");
  const menuStart = categories.indexOf("\u2063MENU:");
  assert.notEqual(menuStart, -1);
  const menu = JSON.parse(categories.slice(menuStart + "\u2063MENU:".length));
  assert.deepEqual(menu.options, ["Food", "Drinks"]);
  assert.match((await send("Drinks")).join("\n"), /Juice/);
});


test("Order & Billing displays priceShown but calculates the bill with priceUsed", async () => {
  const flow = {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "order", type: "order_billing", config: {
        currency: "₹",
        lists: [{ id: "food", name: "Food", items: [
          { name: "Special Burger", priceShown: 150, priceUsed: 100 },
        ] }],
      } },
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "order" }],
  };
  const session = { vars: {}, state: null };
  const send = (message) => handleMessage(flow, message, session, [], true);

  const products = (await send("hello")).join("\n");
  assert.match(products, /Special Burger — ₹150/);
  assert.match((await send("1")).join("\n"), /How many Special Burger/);
  await send("2");
  const bill = (await send("Generate bill")).join("\n");
  assert.match(bill, /Special Burger × 2 — ₹200/);
  assert.match(bill, /Total: ₹200/);
  assert.equal(session.vars.total, 200);
});
