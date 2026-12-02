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
