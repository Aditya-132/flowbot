const express = require("express");
const crypto = require("crypto");
const store = require("./store");
const auth = require("./auth");

const router = express.Router();
let schemaPromise;

function ensureMcpSchema() {
  if (!schemaPromise) {
    schemaPromise = store.pool.query(`
      CREATE TABLE IF NOT EXISTS mcp_tokens (
        id BIGSERIAL PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ,
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS mcp_tokens_user_idx ON mcp_tokens (user_id, revoked_at);
    `).catch((error) => { schemaPromise = null; throw error; });
  }
  return schemaPromise;
}

const base64url = (value) => Buffer.from(value).toString("base64url");
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function signAssertion(userId, flowbotAccessToken, secret) {
  const payload = base64url(JSON.stringify({
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + 60,
    flowbotAccessToken,
  }));
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

router.post("/chat", auth.requireAuth, async (req, res) => {
  const workerUrl = String(process.env.SIDEKICK_WORKER_URL || "").trim().replace(/\/$/, "");
  const secret = process.env.SIDECAR_SERVICE_SECRET;
  if (!workerUrl || !secret) {
    return res.status(503).json({ error: "Sidekick is not configured yet. Set SIDEKICK_WORKER_URL and SIDECAR_SERVICE_SECRET in the FlowBot deployment." });
  }

  const message = String(req.body?.message || "").trim();
  if (!message || message.length > 6000) {
    return res.status(400).json({ error: "Message must contain 1-6000 characters." });
  }

  const history = Array.isArray(req.body?.history)
    ? req.body.history.slice(-10).filter((item) =>
        item && ["user", "assistant"].includes(item.role) && typeof item.content === "string"
      ).map((item) => ({ role: item.role, content: item.content.slice(0, 6000) }))
    : [];

  const mcpToken = "fbm_" + crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(mcpToken);
  let tokenCreated = false;

  try {
    await ensureMcpSchema();
    await store.pool.query(
      "INSERT INTO mcp_tokens (user_id, token_hash) VALUES ($1, $2)",
      [req.user.id, tokenHash]
    );
    tokenCreated = true;

    const assertion = signAssertion(req.user.id, mcpToken, secret);
    const response = await fetch(workerUrl + "/v1/chat", {
      method: "POST",
      headers: {
        "authorization": "Bearer " + assertion,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        message,
        history,
        flowId: typeof req.body?.flowId === "string" ? req.body.flowId.slice(0, 100) : undefined,
        selectedBlockId: typeof req.body?.selectedBlockId === "string" ? req.body.selectedBlockId.slice(0, 100) : undefined,
        page: typeof req.body?.page === "string" ? req.body.page.slice(0, 100) : undefined,
      }),
      signal: AbortSignal.timeout(55000),
    });

    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { data = { error: "Sidekick returned an invalid response." }; }
    return res.status(response.status).json(data);
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut ? "Sidekick took too long to respond. Please try again." : "Could not reach FlowBot Sidekick.",
    });
  } finally {
    if (tokenCreated) {
      await store.pool.query(
        "UPDATE mcp_tokens SET revoked_at = now() WHERE token_hash = $1 AND user_id = $2",
        [tokenHash, req.user.id]
      ).catch((error) => console.error("Sidekick token cleanup failed:", error.message));
    }
  }
});

module.exports = router;
