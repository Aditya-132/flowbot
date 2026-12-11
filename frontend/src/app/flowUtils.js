import { NODE_TYPES, NODE_W, menuLikeTypes, customSteps, lastChoice, branchLabels } from "./config.jsx";

const shade = (hex, f = 0.55) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || "")) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(((n >> 16) & 255) * f) | 0},${(((n >> 8) & 255) * f) | 0},${((n & 255) * f) | 0})`;
};

// resolves look & label for both built-in and user-made blocks
const typeInfo = (n) =>
  n.type === "custom"
    ? { label: n.config?.label || "Custom block", icon: n.config?.icon || "🧩", color: n.config?.color || "#0f766e", desc: "Your custom block" }
    : NODE_TYPES[n.type];

/* ---------- geometry ---------- */
const listRows = (n) => {
  if (menuLikeTypes.has(n.type)) return n.config.options?.length || 0;
  if (n.type === "faq") return n.config.pairs?.length || 0;
  if (n.type === "catalog" || n.type === "product_search") return n.config.items?.length || 0;
  if (n.type === "csat") return 5;
  if (n.type === "custom") return Math.min(customSteps(n).length, 8);
  if (branchLabels[n.type]) return branchLabels[n.type].length;
  return 0;
};
const nodeH = (n) => Math.max(90, 66 + listRows(n) * 26 + 12);
const outPortPos = (n, i) =>
  outputCount(n) > 1 ? { x: n.x + NODE_W, y: n.y + 66 + i * 26 + 13 } : { x: n.x + NODE_W, y: n.y + 60 };
const inPortPos = (n) => ({ x: n.x, y: n.y + 18 });
const outputCount = (n) => {
  if (n.type === "custom") {
    const c = lastChoice(n);
    return c ? Math.max(c.options.length, 1) : 1;
  }
  const fn = NODE_TYPES[n.type]?.outputs;
  if (!fn) return 1;
  const k = fn(n.config || {});
  return Number.isFinite(k) && k > 0 ? k : 1;
};
const portLabel = (n, i) => {
  if (menuLikeTypes.has(n.type)) return (n.config.options || [])[i] || `option ${i + 1}`;
  if (n.type === "custom") return (lastChoice(n)?.options || [])[i] || "";
  if (branchLabels[n.type]) return branchLabels[n.type][i] || "";
  return "";
};

/* ---------- Flow Doctor: instant, offline health check (pure rules, no AI, no network) ----------
   Runs entirely on the nodes/edges already in memory — no save required, no server round-trip.
   Catches what a first-time WhatsApp bot builder always misses: unreachable blocks, dead-end
   branches (an option or an error path nobody wired anywhere), missing/duplicate entry points,
   blank messages, and button text WhatsApp will silently refuse to render as a tappable button. */
function runFlowDoctor(nodes, edges) {
  const issues = []; // {severity: 'error'|'warn'|'info', nodeId, message}
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const welcomes = nodes.filter((n) => n.type === "welcome");

  if (welcomes.length === 0) {
    issues.push({ severity: "error", nodeId: null, message: "No Welcome block — the bot has no entry point and will never start." });
  } else if (welcomes.length > 1) {
    for (const w of welcomes.slice(1)) {
      issues.push({ severity: "warn", nodeId: w.id, message: `Extra Welcome block — only the first one on the canvas is used as the entry point; this one is ignored.` });
    }
  }

  // BFS reachability from every Welcome block, following any wired edge
  const reachable = new Set();
  const queue = welcomes.map((w) => w.id);
  while (queue.length) {
    const id = queue.shift();
    if (reachable.has(id) || !byId[id]) continue;
    reachable.add(id);
    for (const e of edges) if (e.from === id) queue.push(e.to);
  }

  for (const n of nodes) {
    // blank-message check must run before the welcome skip, or Welcome is never checked
    if (["welcome", "goodbye", "text"].includes(n.type) && !String(n.config?.message || "").trim()) {
      issues.push({ severity: "warn", nodeId: n.id, message: `"${typeInfo(n).label}" has no message text.` });
    }
    if (n.type === "welcome") continue;
    if (!reachable.has(n.id)) {
      issues.push({ severity: "warn", nodeId: n.id, message: `"${typeInfo(n).label}" is unreachable — no path from Welcome leads here yet.` });
      continue; // unreachable already explains any "dead" outputs below it
    }
    // a menu with zero options renders an empty list — nothing a customer types can
    // ever match, so everyone who reaches it is permanently stuck. The port check
    // below can't catch this: zero options means zero expected output ports.
    if (menuLikeTypes.has(n.type) && !(n.config?.options || []).length) {
      issues.push({ severity: "error", nodeId: n.id, message: `"${typeInfo(n).label}" has no options — nothing a customer types can match, so anyone who reaches it is permanently stuck.` });
    }
    // terminal blocks (goodbye) really have 0 outputs — outputCount() clamps 0 to 1
    // for canvas port rendering, which would flag every goodbye as a fake dead end
    const outFn = NODE_TYPES[n.type]?.outputs;
    const expected = outFn && outFn(n.config || {}) === 0 ? 0 : outputCount(n);
    const wiredPorts = new Set(edges.filter((e) => e.from === n.id).map((e) => e.fromPort));
    for (let i = 0; i < expected; i++) {
      if (!wiredPorts.has(i)) {
        const label = portLabel(n, i);
        issues.push({ severity: "error", nodeId: n.id, message: `"${typeInfo(n).label}" — ${label ? `the "${label}" branch` : `output ${i + 1}`} isn't connected to anything. A customer who lands there gets no reply.` });
      }
    }
    // WhatsApp only turns a menu into tappable buttons when it has <=3 options
    // each <=20 chars — longer text silently falls back to a numbered list.
    if (n.type === "clickable_menu") {
      const opts = n.config?.options || [];
      if (opts.length > 3) issues.push({ severity: "warn", nodeId: n.id, message: `"Clickable Menu" has more than 3 options — WhatsApp reply buttons support up to 3, so this menu will fall back to a numbered list.` });
      if (opts.some((o) => String(o).length > 20)) issues.push({ severity: "warn", nodeId: n.id, message: `"Clickable Menu" has an option over 20 characters — shorten it to keep the WhatsApp button tappable.` });
    }
  }

  const score = Math.max(0, 100
    - issues.filter((i) => i.severity === "error").length * 12
    - issues.filter((i) => i.severity === "warn").length * 6
    - issues.filter((i) => i.severity === "info").length * 2);
  return { score, issues };
}
const bez = (a, b) => {
  const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
};
const uid = () => Math.random().toString(36).slice(2, 9);

// true below 860px — palette becomes a drawer, inspector a bottom sheet
const nodeSummary = (n) => {
  const c = n.config || {};
  if (menuLikeTypes.has(n.type)) return `${c.prompt || "Choose"} · ${(c.options || []).join(", ")}`;
  if (n.type === "faq") return `${(c.pairs || []).length} keyword repl${(c.pairs || []).length === 1 ? "y" : "ies"}: ${(c.pairs || []).map((p) => p.k).join(", ")}`;
  if (n.type === "collect") return `${c.question} · saves {${c.field}}`;
  if (n.type === "product_card") return `${c.name} · ${c.price}`;
  if (n.type === "catalog") return `${c.title} · ${(c.items || []).length} items`;
  if (n.type === "product_search") return `${c.question} · ${(c.items || []).length} searchable items`;
  if (n.type === "business_hours") return `${c.startTime || `${String(c.startHour ?? 9).padStart(2, "0")}:00`}-${c.endTime || `${String(c.endHour ?? 18).padStart(2, "0")}:00`}`;
  if (n.type === "condition") return `{${c.field}} ${c.operator || "equals"} ${c.value}`;
  if (n.type === "http_request") return `${c.method || "GET"} ${c.url || ""} → {${c.saveAs || "apiResult"}}`;
  if (n.type === "payment_gateway") return `${c.currency || "INR"} ${c.amount || "?"} · ${c.description || "payment"} → paid / failed`;
  if (n.type === "ai_reply") return `AI chat · ${c.provider || "anthropic"} · ${c.model || "default model"}${c.apiKey ? "" : " · ⚠ no key yet"}`;
  if (n.type === "custom") return `${customSteps(n).length} step${customSteps(n).length === 1 ? "" : "s"}`;
  return c.message || c.question || c.caption || c.url || c.note || NODE_TYPES[n.type]?.desc || "";
};

/* ---------- app shell: builder is open to guests; auth appears as a
   modal only when saving, making blocks, exporting code or activating ---------- */
/* ---------- inbox display helpers ---------- */
const CHANNEL_ICON = { twilio: "📞", meta: "🟢", green: "💚", whapi: "📲", whinta: "🟩", widget: "🌐", simulator: "🧪" };
const convoLabel = (key) => {
  const from = key.split("|").slice(1).join("|");
  if (from.startsWith("web:")) return "Web visitor " + from.slice(4, 10);
  return from.replace(/^whatsapp:/, "").replace(/@c\.us$/, "");
};
const fmtTs = (ts) => {
  const d = new Date(ts);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time
    : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + time;
};

export { shade, typeInfo, listRows, nodeH, outPortPos, inPortPos, outputCount, portLabel, runFlowDoctor, bez, uid, nodeSummary, CHANNEL_ICON, convoLabel, fmtTs };
