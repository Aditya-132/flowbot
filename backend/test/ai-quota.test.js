"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

const LIMIT_MESSAGE = "Daily AI limit reached (20/20). Need more usage? Contact +91-7385041646.";

function flowWith(node) {
  return {
    nodes: [
      { id: "welcome", type: "welcome", config: { message: "Welcome" } },
      node,
    ],
    edges: [{ from: "welcome", fromPort: 0, to: node.id }],
  };
}

async function withGroqKey(fn) {
  const previous = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  try { return await fn(); }
  finally {
    if (previous === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous;
  }
}

test("AI Reply block enforces the shared daily quota before calling Groq", async () => {
  await withGroqKey(async () => {
    let consumed = 0;
    const session = { state: null, vars: {} };
    const flow = flowWith({
      id: "ai",
      type: "ai_reply",
      config: { provider: "groq", model: "openai/gpt-oss-120b", greeting: "AI ready" },
    });
    const hooks = {
      consumeAiQuota: async () => {
        consumed += 1;
        return { allowed: false, used: 20, limit: 20 };
      },
    };
    await handleMessage(flow, "start", session, null, false, hooks);
    const replies = await handleMessage(flow, "Hello", session, null, false, hooks);
    assert.equal(consumed, 1);
    assert.deepEqual(replies, [LIMIT_MESSAGE]);
  });
});

test("custom AI steps use the same account-level daily quota", async () => {
  await withGroqKey(async () => {
    let consumed = 0;
    const session = { state: null, vars: {} };
    const flow = flowWith({
      id: "custom",
      type: "custom",
      config: { steps: [{ kind: "ai", provider: "groq", model: "openai/gpt-oss-120b", greeting: "AI ready" }] },
    });
    const hooks = {
      consumeAiQuota: async () => {
        consumed += 1;
        return { allowed: false, used: 20, limit: 20 };
      },
    };
    await handleMessage(flow, "start", session, null, false, hooks);
    const replies = await handleMessage(flow, "Hello", session, null, false, hooks);
    assert.equal(consumed, 1);
    assert.deepEqual(replies, [LIMIT_MESSAGE]);
  });
});

test("AI requests fail closed if quota storage is unavailable", async () => {
  await withGroqKey(async () => {
    const session = { state: null, vars: {} };
    const flow = flowWith({
      id: "ai",
      type: "ai_reply",
      config: { provider: "groq", model: "openai/gpt-oss-120b", greeting: "AI ready" },
    });
    const hooks = { consumeAiQuota: async () => { throw new Error("database unavailable"); } };
    await handleMessage(flow, "start", session, null, false, hooks);
    const replies = await handleMessage(flow, "Hello", session, null, false, hooks);
    assert.deepEqual(replies, ["AI usage limit could not be verified. Please try again shortly."]);
  });
});


test("AI Reply always calls FlowBot-managed Groq, regardless of the node's legacy provider field", async () => {
  await withGroqKey(async () => {
    const originalFetch = global.fetch;
    global.fetch = async (url, options) => {
      assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
      assert.equal(options.headers.Authorization, "Bearer test-key");
      const body = JSON.parse(options.body);
      assert.equal(body.model, "openai/gpt-oss-120b");
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "Groq reply" } }] }),
      };
    };
    try {
      const session = { state: null, vars: {} };
      const flow = flowWith({
        id: "ai",
        type: "ai_reply",
        config: { provider: "sarvam", model: "sarvam-105b", greeting: "AI ready" },
      });
      const hooks = { consumeAiQuota: async () => ({ allowed: true, used: 1, limit: 1000 }) };
      await handleMessage(flow, "start", session, null, false, hooks);
      const replies = await handleMessage(flow, "Hello", session, null, false, hooks);
      assert.deepEqual(replies, ["Groq reply"]);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
