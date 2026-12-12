"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

test("unmatched free text at a menu is routed to its single connected AI Employee", async () => {
  const flow = {
    id: "clinic-menu-ai-fallback",
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "menu", type: "menu", config: { prompt: "How can I help?", options: ["Ask a Question", "Transfer to Human", "Bookings"] } },
      { id: "employee", type: "ai_employee_sarvam", config: { greeting: "I'm your clinic assistant." } },
      { id: "human", type: "text", config: { message: "A human will help you." } },
      { id: "booking", type: "text", config: { message: "Let's book." } },
    ],
    edges: [
      { from: "welcome", fromPort: 0, to: "menu" },
      { from: "menu", fromPort: 0, to: "employee" },
      { from: "menu", fromPort: 1, to: "human" },
      { from: "menu", fromPort: 2, to: "booking" },
    ],
  };
  const session = { state: null, vars: {} };
  await handleMessage(flow, "Hi", session);
  assert.equal(session.state, "menu");

  const replies = await handleMessage(flow, "tell me your speacials", session, null, true);
  assert.equal(session.state, "employee");
  assert.ok(!replies.join("\n").includes("Sorry, I didn't catch that"));
});

test("menu still rejects unmatched text when no AI Employee is connected", async () => {
  const flow = {
    id: "plain-menu",
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "menu", type: "menu", config: { prompt: "Choose", options: ["Bookings"] } },
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "menu" }],
  };
  const session = { state: null, vars: {} };
  await handleMessage(flow, "Hi", session);
  const replies = await handleMessage(flow, "something else", session);
  assert.match(replies.join("\n"), /Sorry, I didn't catch that/);
});
