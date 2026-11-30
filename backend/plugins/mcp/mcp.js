// FlowBot remote MCP endpoint with dedicated, revocable access tokens.
const express = require("express");
const crypto = require("crypto");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");
const store = require("../../store");
const { handleMessage } = require("../../engine");
const { inspectFlow, optimizeFlow, generateTests } = require("../../workflow-intelligence");

const router = express.Router();
const tokenRouter = express.Router();
let schemaPromise;

function ensureSchema() {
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

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const owns = (flow, userId) => !!flow && flow.userId === userId;
const result = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const fail = (message) => ({ content: [{ type: "text", text: message }], isError: true });

async function requireMcpToken(req, res, next) {
  try {
    await ensureSchema();
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (token.startsWith("fbo_")) {
      const oauth = require("./oauth");
      const userId = await oauth.authenticateAccessToken(token);
      if (!userId) {
        res.set("WWW-Authenticate", 'Bearer resource_metadata="' + (process.env.PUBLIC_URL || process.env.APP_URL || "https://flochatbot.com").replace(/\/$/, "") + '/.well-known/oauth-protected-resource/mcp"');
        return res.status(401).json({ error: "invalid or expired OAuth access token" });
      }
      req.mcpUserId = userId;
      return next();
    }
    if (!token.startsWith("fbm_")) {
      res.set("WWW-Authenticate", 'Bearer resource_metadata="' + (process.env.PUBLIC_URL || process.env.APP_URL || "https://flochatbot.com").replace(/\/$/, "") + '/.well-known/oauth-protected-resource/mcp"');
      return res.status(401).json({ error: "OAuth authorization required" });
    }
    const tokenHash = hashToken(token);
    const { rows } = await store.pool.query(
      "SELECT user_id FROM mcp_tokens WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash]
    );
    if (!rows[0]) return res.status(401).json({ error: "invalid or revoked MCP token" });
    req.mcpUserId = rows[0].user_id;
    store.pool.query("UPDATE mcp_tokens SET last_used_at = now() WHERE token_hash = $1", [tokenHash]).catch(() => {});
    next();
  } catch (error) { next(error); }
}

tokenRouter.post("/token", async (req, res, next) => {
  try {
    await ensureSchema();
    const token = "fbm_" + crypto.randomBytes(32).toString("hex");
    await store.pool.query(
      "INSERT INTO mcp_tokens (user_id, token_hash) VALUES ($1, $2)",
      [req.user.id, hashToken(token)]
    );
    const base = (process.env.PUBLIC_URL || process.env.APP_URL || "").replace(/\/$/, "");
    res.status(201).json({
      token,
      endpoint: base ? base + "/mcp" : "/mcp",
      warning: "Copy this token now. It is shown only once. Keep it private.",
    });
  } catch (error) { next(error); }
});

tokenRouter.delete("/token", async (req, res, next) => {
  try {
    await ensureSchema();
    await store.pool.query(
      "UPDATE mcp_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [req.user.id]
    );
    res.json({ ok: true, message: "All FlowBot MCP tokens have been revoked." });
  } catch (error) { next(error); }
});

function validateFlow(nodes, edges) {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) return "nodes and edges must both be arrays";
  if (nodes.length < 1 || nodes.length > 150) return "a bot must contain 1-150 blocks";
  if (edges.length > 1200) return "too many connections";
  const ids = new Set();
  for (const node of nodes) {
    if (!node || typeof node.id !== "string" || !node.id || typeof node.type !== "string" || !node.type)
      return "each block needs a string id and type";
    if (ids.has(node.id)) return "block ids must be unique";
    if (node.config !== undefined && (!node.config || typeof node.config !== "object" || Array.isArray(node.config)))
      return "block config must be an object";
    if (node.type === "custom") {
      const steps = node.config?.steps;
      if (!Array.isArray(steps) || steps.length < 1 || steps.length > 30) return "custom blocks need 1-30 steps";
      if (steps.some((step) => !step || !["say", "ask", "set", "api", "ai", "choice"].includes(step.kind)))
        return "custom block contains an unsupported step";
    }
    ids.add(node.id);
  }
  if (nodes.filter((node) => node.type === "welcome").length !== 1)
    return "a bot must contain exactly one Welcome block";
  for (const edge of edges) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to)) return "a connection references a missing block";
    if (edge.from === edge.to) return "self-connections are not allowed";
    if (nodes.find((node) => node.id === edge.to)?.type === "welcome") return "Welcome cannot be a connection target";
  }
  return null;
}

function cleanReplies(replies) {
  return (replies || []).flatMap((reply) => {
    if (typeof reply !== "string") return [];
    if (reply.startsWith("\u0000")) {
      if (reply.startsWith("\u0000MEDIA:")) {
        try {
          const media = JSON.parse(reply.slice(7));
          return [[media.caption || "Media", media.url].filter(Boolean).join("\n")];
        } catch { return []; }
      }
      return [];
    }
    if (reply.startsWith("\u2063MENU:")) {
      try {
        const menu = JSON.parse(reply.slice("\u2063MENU:".length));
        return [String(menu.prompt || "Choose an option") + "\n" + (menu.options || []).map((x, i) => (i + 1) + ". " + x).join("\n")];
      } catch { return []; }
    }
    return [reply];
  });
}

function buildServer(userId) {
  const server = new McpServer({ name: "flowbot", version: "1.0.0" });

  server.tool("list_bots", "List bots owned by the authenticated FlowBot account.", {}, async () => {
    try {
      const { rows } = await store.pool.query(
        "SELECT id, name, active, updated_at, jsonb_array_length(nodes) AS blocks FROM flows WHERE user_id = $1 ORDER BY updated_at DESC",
        [userId]
      );
      return result(rows.map((row) => ({ id: row.id, name: row.name, active: row.active, blocks: Number(row.blocks), updatedAt: row.updated_at })));
    } catch (error) { return fail(error.message); }
  });

  server.tool("get_bot", "Read a bot's full flowchart. Provider credentials and secrets are never returned.", {
    botId: z.string().min(1).max(64),
  }, async ({ botId }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, userId)) return fail("Bot not found.");
      return result({ id: flow.id, name: flow.name, nodes: flow.nodes, edges: flow.edges, provider: flow.provider, active: flow.active });
    } catch (error) { return fail(error.message); }
  });

  server.tool("create_bot", "Create a saved FlowBot draft from a complete flowchart. Use nodes shaped as {id,type,config} and edges as {from,fromPort,to}. Exactly one Welcome block is required. The bot is not activated.", {
    name: z.string().min(1).max(60),
    nodes: z.array(z.record(z.any())).min(1).max(150),
    edges: z.array(z.record(z.any())).max(1200),
  }, async ({ name, nodes, edges }) => {
    try {
      const error = validateFlow(nodes, edges);
      if (error) return fail(error);
      const flow = await store.upsert({ id: crypto.randomBytes(6).toString("hex"), name: name.trim(), nodes, edges, active: false, userId });
      return result({ ok: true, id: flow.id, name: flow.name, blocks: flow.nodes.length, active: false });
    } catch (error) { return fail(error.message); }
  });

  server.tool("update_bot", "Update an existing owned bot. Supply both nodes and edges to replace the flowchart. Existing provider credentials and activation settings are preserved.", {
    botId: z.string().min(1).max(64),
    name: z.string().min(1).max(60).optional(),
    nodes: z.array(z.record(z.any())).min(1).max(150).optional(),
    edges: z.array(z.record(z.any())).max(1200).optional(),
  }, async ({ botId, name, nodes, edges }) => {
    try {
      const current = await store.get(botId);
      if (!owns(current, userId)) return fail("Bot not found.");
      if ((nodes && !edges) || (!nodes && edges)) return fail("Provide both nodes and edges when replacing the flowchart.");
      const nextNodes = nodes || current.nodes, nextEdges = edges || current.edges;
      const error = validateFlow(nextNodes, nextEdges);
      if (error) return fail(error);
      const saved = await store.upsert({
        id: current.id, userId, name: name ? name.trim() : current.name,
        ...(nodes ? { nodes: nextNodes, edges: nextEdges } : {}),
      });
      return result({ ok: true, id: saved.id, name: saved.name, blocks: saved.nodes.length });
    } catch (error) { return fail(error.message); }
  });

  server.tool("simulate_bot", "Test a saved bot with an incoming message using FlowBot's deterministic engine. Simulation state is isolated per MCP user and bot; set reset=true to restart the test conversation. No real WhatsApp message is sent.", {
    botId: z.string().min(1).max(64),
    message: z.string().max(3500),
    reset: z.boolean().optional(),
  }, async ({ botId, message, reset }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, userId)) return fail("Bot not found.");
      const key = "mcp|" + userId + "|" + botId;
      if (reset) await store.deleteChatSession(key);
      const session = (await store.getChatSession(key)) || { state: null, vars: {} };
      const replies = await handleMessage(flow, message, session);
      await store.saveChatSession(key, botId, session);
      return result({ replies: cleanReplies(replies), variables: session.vars || {} });
    } catch (error) { return fail(error.message); }
  });

  server.tool("list_custom_blocks", "List the authenticated user's saved Block Lab custom blocks.", {}, async () => {
    try { return result(await store.listBlocks(userId)); }
    catch (error) { return fail(error.message); }
  });


  server.tool("validate_bot", "Run structural diagnostics on an owned bot: missing connections, unreachable blocks, invalid ports, dead ends, and unsafe embedded secrets. Read-only; does not change the bot.", {
    botId: z.string().min(1).max(64),
  }, async ({ botId }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, userId)) return fail("Bot not found.");
      return result(inspectFlow(flow));
    } catch (error) { return fail(error.message); }
  });

  server.tool("optimize_bot", "Analyze an owned bot and return safe optimization suggestions. This tool never applies changes automatically.", {
    botId: z.string().min(1).max(64),
  }, async ({ botId }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, userId)) return fail("Bot not found.");
      return result(optimizeFlow(flow));
    } catch (error) { return fail(error.message); }
  });

  server.tool("generate_workflow_tests", "Generate deterministic structural path tests for an owned bot. No WhatsApp messages or external side effects are triggered.", {
    botId: z.string().min(1).max(64),
  }, async ({ botId }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, userId)) return fail("Bot not found.");
      return result(generateTests(flow));
    } catch (error) { return fail(error.message); }
  });

  server.tool("get_block_catalog", "Return FlowBot's supported built-in block types and their configuration fields, output-port behaviour, and custom block step kinds. Use this before designing or editing a workflow.", {}, async () => {
    return result({
      builtInTypes: ["welcome","menu","clickable_menu","faq","collect","goodbye","text","quick_reply","link","image","coupon","product_card","catalog","product_search","order_status","tracking_link","appointment","booking_confirm","lead_qualify","collect_email","collect_phone","collect_address","csat","feedback","language","business_hours","human_handoff","tag_customer","set_variable","condition","save_note","payment_link","return_policy","shipping_info","abandoned_cart","review_request","collect_number","location","contact_card","http_request","ai_reply","custom"],
      connectionShape: { from: "source block id", fromPort: "zero-based output index", to: "target block id" },
      rules: ["Exactly one Welcome block; it is the entry point and cannot be a connection target.","Menu-like blocks have one output per option; connect each output index to its matching branch.","Condition, Business Hours, HTTP Request and Product Search have two outputs; output 0 is the first/success/true branch and output 1 is the second/failure/false branch.","CSAT has five outputs for ratings 1-5.","Goodbye has no outputs.","Single-output blocks use output 0.","AI Reply and custom AI steps require the bot owner's BYOK key; never embed secrets in workflow config.","Live execution stays deterministic; MCP simulation is isolated and must not send real messages."],
      customStepKinds: ["say","ask","set","api","ai","choice"]
    });
  });

  return server;
}

router.use(requireMcpToken);
router.all("/", async (req, res) => {
  const server = buildServer(req.mcpUserId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("FlowBot MCP request failed:", error);
    if (!res.headersSent) res.status(500).json({ error: "MCP request failed" });
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
});

module.exports = { router, tokenRouter };
