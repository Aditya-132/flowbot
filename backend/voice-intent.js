// Universal voice intent interpreter. It never executes blocks or invents graph edges;
// it only normalizes the customer's utterance to the active block's configured input
// and extracts bounded session variables for the deterministic engine.
const MODEL = "openai/gpt-oss-120b";
const { buildVoiceContext } = require("./voice-context");
const SECRET_KEY = /token|secret|password|apikey|authorization|credential/i;

function activeNode(flow, state) {
  const raw = String(state || "");
  const parts = raw.split("|");
  const prefixedStates = new Set(["ask", "order", "ai_shop", "mini_store", "mini_cart", "takeover", "step", "pay"]);
  const id = prefixedStates.has(parts[0]) ? parts[1] : parts[0];
  return (flow.nodes || []).find((node) => node.id === id) || null;
}

function safeConfig(node) {
  if (!node) return null;
  const c = node.config || {};
  const out = { type: node.type, id: node.id };
  for (const key of ["label", "question", "prompt", "title", "field", "options", "items", "products", "lists", "variables", "context", "businessName", "businessDescription", "description", "message", "greeting", "ack", "name", "currency"]) {
    if (c[key] !== undefined) out[key] = c[key];
  }
  if (Array.isArray(out.products)) out.products = out.products.slice(0, 30).map((p) => ({ name: p?.name, specifications: p?.specifications }));
  if (Array.isArray(out.items)) out.items = out.items.slice(0, 30).map((p) => ({ name: p?.name, keywords: p?.keywords }));
  return out;
}

function parseModelJson(value) {
  const text = String(value || "").replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

async function interpretVoiceIntent(flow, session, userText) {
  const original = String(userText || "").trim().slice(0, 3500);
  const token = String(process.env.GROQ_API_KEY || "").trim();
  if (!token) throw new Error("FlowBot voice intent is not configured (GROQ_API_KEY missing).");
  const current = activeNode(flow, session?.state);
  const allowedFields = new Set(["product", "product_name", "color", "colour", "size", "quantity", "category", "choice", "email", "phone", "address", "name", "orderId", "trackingId", "appointmentTime"]);
  for (const node of flow.nodes || []) {
    const c = node.config || {};
    if (typeof c.field === "string") allowedFields.add(c.field);
    if (typeof c.saveAs === "string") allowedFields.add(c.saveAs);
    for (const item of Array.isArray(c.variables) ? c.variables : []) if (item?.name) allowedFields.add(String(item.name));
  }
  const system = [
    "You are FlowBot's universal WhatsApp voice-intent interpreter. Understand Hindi, English and Hinglish.",
    "You do NOT execute actions, call APIs, choose unconfigured destinations, or invent products/options.",
    "Interpret the utterance using the bot context, current block, and existing session variables.",
    "If current block has options, map the utterance to exactly one configured option and put its exact text in normalizedText. If no confident match, ask one concise clarification.",
    "Extract explicitly stated values such as product, category, colour/color, size, quantity and configured collect fields into variables. Never guess missing values.",
    "For payment, cancellation, order mutation, Shopify writes, external API/email, or handoff intents, set requiresConfirmation=true and ask for confirmation; do not trigger the action.",
    "Return ONLY JSON: {\"normalizedText\":string,\"variables\":object,\"clarification\":string|null,\"requiresConfirmation\":boolean}.",
    "Only use variable keys from this allowlist: " + JSON.stringify([...allowedFields]),
    "Bot: " + String(flow.name || "WhatsApp bot"),
    "Recent conversation and business context: " + buildVoiceContext(flow, session),
    "Current block: " + JSON.stringify(safeConfig(current)),
    "All existing flow blocks: " + JSON.stringify((flow.nodes || []).map((n) => safeConfig(n))),
    "Active conversation state: " + String(session?.state || "starting"),
    "Current Mini Store cart: " + JSON.stringify((session?.miniStoreCart || []).map((line) => ({ name: line.name, quantity: line.quantity, price: line.price }))),
    "Existing variables: " + JSON.stringify(session?.vars || {}),
  ].join("\n");
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      max_tokens: 500,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: original }],
    }),
    signal: AbortSignal.timeout(18000),
  });
  if (!response.ok) throw new Error(`Groq voice intent failed (${response.status}).`);
  const data = await response.json();
  const result = parseModelJson(data.choices?.[0]?.message?.content);
  const variables = {};
  if (result.variables && typeof result.variables === "object" && !Array.isArray(result.variables)) {
    for (const [key, value] of Object.entries(result.variables)) {
      if (!allowedFields.has(key) || SECRET_KEY.test(key) || !/^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/.test(key)) continue;
      if (["string", "number", "boolean"].includes(typeof value)) variables[key] = String(value).slice(0, 200);
    }
  }
  return {
    normalizedText: String(result.normalizedText || original).trim().slice(0, 1000) || original,
    variables,
    clarification: String(result.clarification || "").trim().slice(0, 500) || null,
    requiresConfirmation: result.requiresConfirmation === true,
  };
}

module.exports = { interpretVoiceIntent, activeNode };
