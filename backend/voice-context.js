// Build a compact domain hint for Sarvam Saaras from the bot and its active session.
// Whisper's prompt is deliberately bounded; the complete transcript still enters the
// normal FlowBot engine, which retains the customer's AI/session history.
const CONTEXT_FIELDS = [
  "context", "businessName", "businessDescription", "description", "name", "title",
  "label", "question", "prompt", "message", "greeting", "options", "products",
  "items", "faqs", "faq", "categories", "specifications", "keywords", "services",
];

function compact(value, depth = 0) {
  if (value == null || depth > 3) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => compact(item, depth + 1)).filter(Boolean).join(", ");
  if (typeof value === "object") {
    return Object.entries(value).map(([key, item]) => {
      if (/token|secret|password|api.?key|authorization|credential/i.test(key)) return "";
      const text = compact(item, depth + 1);
      return text ? `${key}: ${text}` : "";
    }).filter(Boolean).join("; ");
  }
  return "";
}

function buildVoiceContext(flow, session) {
  const parts = [];
  if (flow?.name) parts.push(`Business/bot: ${flow.name}`);
  for (const node of Array.isArray(flow?.nodes) ? flow.nodes : []) {
    const config = node?.config || {};
    const fields = CONTEXT_FIELDS.filter((key) => config[key] !== undefined && config[key] !== null && config[key] !== "");
    if (!fields.length) continue;
    const values = fields.map((key) => `${key}: ${compact(config[key])}`).filter((item) => !item.endsWith(": "));
    if (values.length) parts.push(`${node.type || "block"}: ${values.join(" | ")}`);
  }
  const vars = session?.vars && typeof session.vars === "object" ? session.vars : {};
  const usefulVars = Object.entries(vars).filter(([key, value]) => value != null && value !== "" && !/token|secret|password|api.?key|authorization/i.test(key));
  if (usefulVars.length) parts.push(`Current conversation details: ${compact(Object.fromEntries(usefulVars))}`);
  const histories = [session?.aiHist, session?.aiTakeoverHistory, session?.aiShopHistory];
  for (const history of histories) {
    const entries = Array.isArray(history) ? history : Object.values(history || {}).flatMap((item) => Array.isArray(item) ? item : []);
    const recent = entries.slice(-8).map((entry) => `${entry.role || "chat"}: ${String(entry.content || "").slice(0, 180)}`).filter((entry) => !entry.endsWith(": "));
    if (recent.length) parts.push(`Recent conversation: ${recent.join(" | ")}`);
  }
  return parts.join(". ").replace(/\s+/g, " ").slice(0, 900);
}

module.exports = { buildVoiceContext };
