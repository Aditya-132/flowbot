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
    assert.match(captured.sql, /PRIMARY KEY/); // schema-level uniqueness is enforced by the table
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
