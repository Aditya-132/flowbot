"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

async function withMockRoute(decision, fn) {
  const previousKey = process.env.GROQ_API_KEY;
  const previousFetch = global.fetch;
  process.env.GROQ_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(decision) } }],
    }),
  });
  try {
    return await fn();
  } finally {
    if (previousKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previousKey;
    global.fetch = previousFetch;
  }
}

function takeoverFlow(finalNode) {
  return {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      { id: "takeover", type: "ai_takeover", config: { greeting: "How can I help?" } },
      finalNode,
    ],
    edges: [{ from: "welcome", fromPort: 0, to: "takeover" }],
  };
}

test("AI Takeover runs the Goodbye block when it decides the customer is done", async () => {
  await withMockRoute({ action: "finish", reply: "All sorted!" }, async () => {
    const flow = takeoverFlow({
      id: "goodbye",
      type: "goodbye",
      config: { message: "Thanks for contacting us. Have a great day!" },
    });
    const session = { state: null, vars: {} };

    await handleMessage(flow, "start", session);
    const replies = await handleMessage(flow, "That's all, thank you", session);

    assert.deepEqual(replies, ["Thanks for contacting us. Have a great day!"]);
    assert.equal(session.state, null);
    assert.equal(session.aiTakeoverNodeId, undefined);
    assert.equal(session.aiTakeoverHistory, undefined);
  });
});

test("AI Takeover falls back to the last terminal block when no Goodbye exists", async () => {
  await withMockRoute({ action: "finish", reply: "All sorted!" }, async () => {
    const flow = takeoverFlow({
      id: "final-message",
      type: "text",
      config: { message: "Your request is complete." },
    });
    const session = { state: null, vars: {} };

    await handleMessage(flow, "start", session);
    const replies = await handleMessage(flow, "That's all, thank you", session);

    assert.deepEqual(replies, ["Your request is complete."]);
    assert.equal(session.state, null);
    assert.equal(session.aiTakeoverNodeId, undefined);
  });
});
