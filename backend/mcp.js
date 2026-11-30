// FlowBot MCP server: lets AI clients create, inspect, edit and simulate bots.
// Authentication uses dedicated, revocable FlowBot MCP tokens (never provider keys).
const express = require("express");
const crypto = require("crypto");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");
const { handleMessage } = require("./engine");

const router = express.Router();
const tokenRouter = express.Router();

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const owns = (flow, userId) => flow && (!flow.userId || flow.userId === userId);
const result = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const fail = (message) => ({ content: [{ type: "text", text: message }], isError: true });

async function requireMcpToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token.startsWith("fbm_")) return res.status(401).json({ error: "FlowBot MCP token required" });
    const tokenHash = hashToken(token);
    const { rows } = await require("./store").pool.query(
      "SELECT user_id FROM mcp_tokens WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash]
    );
    if (!rows[0]) return res.status(401).json({ error: "invalid or revoked MCP token" });
    req.mcpUserId = rows[0].user_id;
    require("./store").pool.query(
      "UPDATE mcp_tokens SET last_used_at = now() WHERE token_hash = $1",
      [tokenHash]
    ).catch(() => {});
    next();
  } catch (e) { next(e); }
}

// Create/revoke dedicated MCP credentials from an authenticated FlowBot account.
tokenRouter.post("/token", async (req, res, next) => {
  try {
    const token = "fbm_" + crypto.randomBytes(32).toString("hex");
    await require("./store").pool.query(
      "INSERT INTO mcp_tokens (user_id, token_hash) VALUES ($1, $2)",
      [req.user.id, hashToken(token)]
    );
    res.status(201).json({
      token,
      endpoint: (process.env.PUBLIC_URL || process.env.APP_URL || "").replace(/\/$/, "") + "/mcp",
      warning: "Copy this token now. It is shown only once. Keep it private.",
    });
  } catch (e) { next(e); }
});

tokenRouter.delete("/token", async (req, res, next) => {
  try {
    await require("./store").pool.query(
      "UPDATE mcp_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [req.user.id]
    );
    res.json({ ok: true, message: "All FlowBot MCP tokens have been revoked." });
  } catch (e) { next(e); }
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
    ids.add(node.id);
  }
  for (const edge of edges) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to)) return "a connection references a missing block";
    if (edge.from === edge.to) return "self-connections are not allowed";
  }
  return null;
}

function createServer(store) {
  const server = new McpServer({ name: "flowbot", version: "1.0.0" });

  server.tool("list_bots", "List the authenticated user's FlowBot bots. Returns names, ids, block counts and active state.", {}, async () => {
    try { return result(await store.list(createServer.userId)); }
    catch (e) { return fail(e.message); }
  });

  server.tool("get_bot", "Read a bot's complete flowchart (nodes and edges). Provider credentials are never exposed.", {
    botId: z.string().min(1),
  }, async ({ botId }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, createServer.userId)) return fail("Bot not found.");
      return result({ id: flow.id, name: flow.name, nodes: flow.nodes, edges: flow.edges, provider: flow.provider, active: flow.active });
    } catch (e) { return fail(e.message); }
  });

  server.tool("create_bot", "Create and save a new FlowBot draft from a flowchart. Use standard FlowBot node objects {id,type,config} and edges {from,fromPort,to}. Does not activate the bot.", {
    name: z.string().min(1).max(60),
    nodes: z.array(z.record(z.any())).min(1).max(150),
    edges: z.array(z.record(z.any())).max(1200),
  }, async ({ name, nodes, edges }) => {
    try {
      const error = validateFlow(nodes, edges);
      if (error) return fail(error);
      const flow = await store.upsert({
        id: crypto.randomBytes(6).toString("hex"),
        name: name.trim(),
        nodes,
        edges,
        active: false,
        userId: createServer.userId,
      });
      return result({ ok: true, id: flow.id, name: flow.name, blocks: flow.nodes.length, active: false });
    } catch (e) { return fail(e.message); }
  });

  server.tool("update_bot", "Update an existing bot's name and/or complete flowchart. Supply both nodes and edges when changing the flow. Existing provider configuration is preserved.", {
    botId: z.string().min(1),
    name: z.string().min(1).max(60).optional(),
    nodes: z.array(z.record(z.any())).min(1).max(150).optional(),
    edges: z.array(z.record(z.any())).max(1200).optional(),
  }, async ({ botId, name, nodes, edges }) => {
    try {
      const current = await store.get(botId);
      if (!owns(current, createServer.userId)) return fail("Bot not found.");
      if ((nodes && !edges) || (!nodes && edges)) return fail("Provide both nodes and edges when updating the flow.");
      const nextNodes = nodes || current.nodes;
      const nextEdges = edges || current.edges;
      const error = validateFlow(nextNodes, nextEdges);
      if (error) return fail(error);
      const saved = await store.upsert({
        id: current.id,
        userId: createServer.userId,
        name: name ? name.trim() : current.name,
        ...(nodes ? { nodes: nextNodes, edges: nextEdges } : {}),
      });
      return result({ ok: true, id: saved.id, name: saved.name, blocks: saved.nodes.length });
    } catch (e) { return fail(e.message); }
  });

  server.tool("simulate_bot", "Send a test message through the same deterministic FlowBot engine used by the simulator and live WhatsApp webhooks. Conversation state is kept separately for this MCP user; set reset=true to start over.", {
    botId: z.string().min(1),
    message: z.string().max(3500),
    reset: z.boolean().optional(),
  }, async ({ botId, message, reset }) => {
    try {
      const flow = await store.get(botId);
      if (!owns(flow, createServer.userId)) return fail("Bot not found.");
      const key = `mcp|${createServer.userId}|${botId}`;
      if (reset) await store.deleteChatSession(key);
      const session = (await store.getChatSession(key)) || { state: null, vars: {} };
      const replies = await handleMessage(flow, message, session);
      await store.saveChatSession(key, botId, session);
      return result({ replies: replies.filter((x) => typeof x === "string" && !x.startsWith("\\u0000")).slice(0, 30) });
    } catch (e) { return fail(e.message); }
  });

  server.tool("list_custom_blocks", "List this user's saved Block Lab custom blocks, including their step definitions.", {}, async () => {
    try { return result(await store.listBlocks(createServer.userId)); }
    catch (e) { return fail(e.message); }
  });

  return server;
}

router.use(requireMcpToken);
router.all("/", async (req, res) => {
  const server = createServer(require("./store"));
  // Set per-request identity without sharing state between simultaneous clients.
  createServer.userId = req.mcpUserId;
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error("FlowBot MCP request failed:", e);
    if (!res.headersSent) res.status(500).json({ error: "MCP request failed" });
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
});

module.exports = { router, tokenRouter };
