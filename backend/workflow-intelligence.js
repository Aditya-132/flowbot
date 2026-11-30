// Deterministic graph diagnostics for FlowBot's builder and MCP copilot.
// This module never runs customer-facing actions or changes the live engine.
const { outputCount: catalogOutputCount } = require("./block-catalog");
const PORTS = {
  menu: (c) => (c.options || []).length,
  clickable_menu: (c) => (c.options || []).length,
  quick_reply: (c) => (c.options || []).length,
  lead_qualify: (c) => (c.options || []).length,
  language: (c) => (c.options || []).length,
  condition: () => 2,
  business_hours: () => 2,
  http_request: () => 2,
  product_search: () => 2,
  csat: () => 5,
  goodbye: () => 0,
  text: () => 1,
  welcome: () => 1,
  faq: () => 1,
  collect: () => 1,
  collect_email: () => 1,
  collect_phone: () => 1,
  collect_address: () => 1,
  collect_number: () => 1,
  ai_reply: () => 1,
  human_handoff: () => 1,
  human_handoff_resolver: () => 0,
};

function inspectFlow(flow) {
  const nodes = Array.isArray(flow?.nodes) ? flow.nodes : [];
  const edges = Array.isArray(flow?.edges) ? flow.edges : [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const incoming = new Map(nodes.map((n) => [n.id, 0]));
  const outgoing = new Map(nodes.map((n) => [n.id, []]));
  const issues = [];
  const seenIds = new Set();
  for (const n of nodes) {
    if (!n?.id || !n?.type) issues.push({ severity: "error", code: "invalid_block", nodeId: n?.id || null, message: "Every block needs an id and type." });
    if (seenIds.has(n?.id)) issues.push({ severity: "error", code: "duplicate_id", nodeId: n.id, message: "Block ids must be unique." });
    seenIds.add(n?.id);
  }
  const welcomes = nodes.filter((n) => n.type === "welcome");
  if (welcomes.length !== 1) issues.push({ severity: "error", code: "welcome_count", message: "A flow must contain exactly one Welcome block." });
  const portsUsed = new Set();
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to)) {
      issues.push({ severity: "error", code: "dangling_edge", message: "A connection references a block that does not exist." });
      continue;
    }
    if (byId.get(e.to).type === "welcome") issues.push({ severity: "error", code: "welcome_target", nodeId: e.to, message: "Welcome cannot receive a connection." });
    if (e.from === e.to) issues.push({ severity: "error", code: "self_loop", nodeId: e.from, message: "A block cannot connect to itself." });
    const port = Number.isInteger(e.fromPort) ? e.fromPort : 0;
    const key = e.from + ":" + port;
    if (portsUsed.has(key)) issues.push({ severity: "error", code: "duplicate_output", nodeId: e.from, message: "An output port has more than one connection." });
    portsUsed.add(key);
    incoming.set(e.to, (incoming.get(e.to) || 0) + 1);
    outgoing.get(e.from).push({ ...e, fromPort: port });
  }
  const root = welcomes[0];
  const reachable = new Set();
  if (root) {
    const q = [root.id];
    while (q.length) {
      const id = q.shift();
      if (reachable.has(id)) continue;
      reachable.add(id);
      for (const e of outgoing.get(id) || []) if (!reachable.has(e.to)) q.push(e.to);
    }
  }
  for (const n of nodes) {
    if (n.type !== "welcome" && !reachable.has(n.id)) issues.push({ severity: "warning", code: "unreachable", nodeId: n.id, message: "This block cannot be reached from Welcome." });
    const expected = catalogOutputCount(n.type, n.config || {}) ?? PORTS[n.type]?.(n.config || {});
    const used = new Set((outgoing.get(n.id) || []).map((e) => e.fromPort));
    if (expected > 0) {
      for (let p = 0; p < expected; p++) if (!used.has(p)) issues.push({ severity: "warning", code: "unwired_output", nodeId: n.id, port: p, message: "An output branch is not connected." });
      for (const p of used) if (p >= expected) issues.push({ severity: "error", code: "invalid_port", nodeId: n.id, port: p, message: "Connection uses an output port that this block does not have." });
    }
    if (n.type !== "goodbye" && (outgoing.get(n.id) || []).length === 0 && expected !== 0)
      issues.push({ severity: "warning", code: "dead_end", nodeId: n.id, message: "This block has no outgoing connection; the conversation may stop here." });
    if (n.type === "ai_reply" && n.config?.apiKey) issues.push({ severity: "warning", code: "embedded_secret", nodeId: n.id, message: "Remove API keys from the flow and configure them securely." });
    if (n.type === "http_request" && !/^https:\/\//i.test(String(n.config?.url || ""))) issues.push({ severity: "warning", code: "http_url", nodeId: n.id, message: "HTTP Request should use a valid HTTPS URL." });
  }
  const counts = { blocks: nodes.length, connections: edges.length, reachable: reachable.size, errors: issues.filter(x => x.severity === "error").length, warnings: issues.filter(x => x.severity === "warning").length };
  return { valid: counts.errors === 0, counts, issues };
}

function optimizeFlow(flow) {
  const report = inspectFlow(flow);
  const reachableIds = new Set();
  const nodes = flow.nodes || [];
  const edges = flow.edges || [];
  const welcome = nodes.find(n => n.type === "welcome");
  if (welcome) {
    const map = new Map(nodes.map(n => [n.id, []]));
    for (const e of edges) if (map.has(e.from)) map.get(e.from).push(e.to);
    const q = [welcome.id];
    while (q.length) { const id = q.shift(); if (reachableIds.has(id)) continue; reachableIds.add(id); q.push(...(map.get(id) || [])); }
  }
  return {
    report,
    suggestions: [
      ...report.issues.filter(x => x.code === "unreachable").map(x => ({ code: x.code, nodeId: x.nodeId, action: "Connect this block to a reachable branch or remove it." })),
      ...report.issues.filter(x => x.code === "unwired_output").map(x => ({ code: x.code, nodeId: x.nodeId, port: x.port, action: "Connect this output to a meaningful next step or an explicit end block." })),
      ...report.issues.filter(x => x.code === "dead_end").map(x => ({ code: x.code, nodeId: x.nodeId, action: "Add a next step, a menu loop, or a Goodbye block." })),
      ...report.issues.filter(x => x.code === "embedded_secret").map(x => ({ code: x.code, nodeId: x.nodeId, action: "Remove the key from the saved flow and use a server-side secret." })),
    ],
    safeToApplyAutomatically: false,
  };
}

// Create deterministic smoke-test paths from each reachable output branch.
// Tests are descriptions, not real customer messages or provider calls.
function generateTests(flow) {
  const nodes = flow.nodes || [];
  const edges = flow.edges || [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  const outgoing = new Map(nodes.map(n => [n.id, []]));
  for (const e of edges) if (outgoing.has(e.from)) outgoing.get(e.from).push(e);
  const root = nodes.find(n => n.type === "welcome");
  if (!root) return { tests: [], report: inspectFlow(flow) };
  const tests = [];
  const queue = [{ id: root.id, path: [root.id], seen: new Set([root.id]) }];
  while (queue.length && tests.length < 100) {
    const cur = queue.shift();
    const next = outgoing.get(cur.id) || [];
    if (!next.length || byId.get(cur.id)?.type === "goodbye") {
      tests.push({ name: "Path " + (tests.length + 1), blockIds: cur.path, outcome: byId.get(cur.id)?.type === "goodbye" ? "ends" : "possible_dead_end" });
      continue;
    }
    for (const e of next) {
      if (cur.seen.has(e.to)) {
        tests.push({ name: "Loop from " + cur.id, blockIds: [...cur.path, e.to], outcome: "loop" });
        continue;
      }
      const seen = new Set(cur.seen); seen.add(e.to);
      queue.push({ id: e.to, path: [...cur.path, e.to], seen });
    }
  }
  return { tests, report: inspectFlow(flow), note: "Structural dry-run only. No WhatsApp, HTTP, email, or AI side effects are executed." };
}

module.exports = { inspectFlow, optimizeFlow, generateTests };
