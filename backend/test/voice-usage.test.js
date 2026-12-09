const test = require("node:test");
const assert = require("node:assert/strict");
const store = require("../store");

test("free voice access is tracked per distinct bot/customer conversation", async () => {
  const originalQuery = store.pool.query;
  let captured;
  store.pool.query = async (sql, params) => {
    captured = { sql, params };
    return { rows: [{ premium: false, allowed: true, used: 2, lifetime_limit: 2 }] };
  };
  try {
    const result = await store.consumeVoiceConversation("user-1", "bot-1|919876543210");
    assert.deepEqual(result, { allowed: true, premium: false, used: 2, limit: 2 });
    assert.deepEqual(captured.params, ["user-1", "bot-1|919876543210", 2]);
    assert.match(captured.sql, /pg_advisory_xact_lock/);
    assert.match(captured.sql, /ON CONFLICT \(user_id, conversation_key\)/);
  } finally {
    store.pool.query = originalQuery;
  }
});

test("paid voice access bypasses the lifetime free allowance", async () => {
  const originalQuery = store.pool.query;
  store.pool.query = async () => ({
    rows: [{ premium: true, allowed: true, used: 2, lifetime_limit: 2 }],
  });
  try {
    const result = await store.consumeVoiceConversation("paid-user", "bot-1|919876543210");
    assert.equal(result.allowed, true);
    assert.equal(result.premium, true);
  } finally {
    store.pool.query = originalQuery;
  }
});

test("voice allowance blocks a third distinct free conversation", async () => {
  const originalQuery = store.pool.query;
  store.pool.query = async () => ({
    rows: [{ premium: false, allowed: false, used: 2, lifetime_limit: 2 }],
  });
  try {
    const result = await store.consumeVoiceConversation("free-user", "bot-2|919876543210");
    assert.equal(result.allowed, false);
    assert.equal(result.used, 2);
    assert.equal(result.limit, 2);
  } finally {
    store.pool.query = originalQuery;
  }
});


test("Starter voice quota is 200 inputs per account-local day", async () => {
  const originalQuery = store.pool.query;
  let captured;
  store.pool.query = async (sql, params) => {
    captured = { sql, params };
    return { rows: [{ plan_id: "starter", usage_limit: 200, used: 200, allowed: false }] };
  };
  try {
    const result = await store.consumeVoiceInput("starter-user", "bot-1|simulator", 2);
    assert.deepEqual(result, { allowed: false, planId: "starter", used: 200, limit: 200 });
    assert.deepEqual(captured.params, ["starter-user", "bot-1|simulator", 2, 0]);
    assert.match(captured.sql, /WHEN 'starter' THEN 200/);
    assert.match(captured.sql, /WHEN 'test_1rs' THEN 200/);
    assert.match(captured.sql, /voice_usage_daily/);
    assert.match(captured.sql, /request_count\s*<\s*\(SELECT daily_limit FROM plan_limit\)/);
  } finally {
    store.pool.query = originalQuery;
  }
});

test("owner Test Plan can override the daily voice quota without changing the public Starter quota", async () => {
  const originalQuery = store.pool.query;
  let captured;
  store.pool.query = async (sql, params) => {
    captured = { sql, params };
    return { rows: [{ plan_id: "test_1rs", usage_limit: 200, used: 199, allowed: true }] };
  };
  try {
    const result = await store.consumeVoiceInput("owner-user", "bot-1|simulator", 2, 200);
    assert.deepEqual(result, { allowed: true, planId: "test_1rs", used: 199, limit: 200 });
    assert.deepEqual(captured.params, ["owner-user", "bot-1|simulator", 2, 200]);
    assert.match(captured.sql, /WHEN \$4::int > 0 THEN \$4::int/);
  } finally {
    store.pool.query = originalQuery;
  }
});

test("Scale voice quota is 1,000 inputs per account-local day", async () => {
  const originalQuery = store.pool.query;
  store.pool.query = async () => ({
    rows: [{ plan_id: "scale", usage_limit: 1000, used: 999, allowed: true }],
  });
  try {
    const result = await store.consumeVoiceInput("scale-user", "bot-1|simulator", 2);
    assert.deepEqual(result, { allowed: true, planId: "scale", used: 999, limit: 1000 });
  } finally {
    store.pool.query = originalQuery;
  }
});

test("Free voice quota remains two lifetime conversations", async () => {
  const originalQuery = store.pool.query;
  store.pool.query = async () => ({
    rows: [{ plan_id: "free", usage_limit: 2, used: 2, allowed: false }],
  });
  try {
    const result = await store.consumeVoiceInput("free-user", "bot-2|simulator", 2);
    assert.deepEqual(result, { allowed: false, planId: "free", used: 2, limit: 2 });
  } finally {
    store.pool.query = originalQuery;
  }
});
