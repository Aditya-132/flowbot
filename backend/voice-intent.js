// Universal voice intent interpreter. It never executes blocks or invents graph edges;
// it normalizes natural speech to the active block's real inputs and extracts
// bounded session variables for FlowBot's deterministic engine.
const MODELS = { groq: "openai/gpt-oss-120b", sarvam: "sarvam-105b" };
const { buildVoiceContext } = require("./voice-context");
const SECRET_KEY = /token|secret|password|apikey|authorization|credential/i;
const MENU_TYPES = new Set(["menu", "clickable_menu", "quick_reply", "language", "lead_qualify", "interactive_list"]);

function activeNode(flow, state) {
  const parts = String(state || "").split("|");
  const prefixedStates = new Set(["ask", "order", "ai_shop", "mini_store", "mini_cart", "takeover", "step", "pay"]);
  const id = prefixedStates.has(parts[0]) ? parts[1] : parts[0];
  return (flow.nodes || []).find((node) => node.id === id) || null;
}

function safeConfig(node) {
  if (!node) return null;
  const c = node.config || {};
  const out = { type: node.type, id: node.id };
  for (const key of ["label", "question", "prompt", "title", "field", "saveAs", "options", "items", "products", "lists", "variables", "context", "businessName", "businessDescription", "description", "message", "greeting", "ack", "name", "currency", "category", "keywords"]) {
    if (c[key] !== undefined) out[key] = c[key];
  }
  for (const key of ["products", "items"]) {
    if (Array.isArray(out[key])) {
      out[key] = out[key].slice(0, 30).map((p) => {
        if (typeof p === "string") return p;
        if (!p || typeof p !== "object") return p;
        const safe = {};
        for (const field of ["name", "title", "label", "value", "description", "specifications", "keywords", "category", "price", "id"]) {
          if (p[field] !== undefined) safe[field] = p[field];
        }
        return safe;
      });
    }
  }
  return out;
}

function stateInstructions(flow, session, node) {
  const parts = String(session?.state || "").split("|");
  const prefix = parts[0];
  const stage = prefix === "mini_store" || prefix === "mini_cart" ? parts[2] : "";
  const c = node?.config || {};
  if (prefix === "mini_store") {
    const products = (Array.isArray(c.products) ? c.products : []).slice(0, 3);
    if (stage === "select") {
      return [
        "ACTIVE MINI STORE TASK: customer is choosing one product to add.",
        "Only valid engine inputs are exact strings Add to Cart 1 through Add to Cart " + products.length + ".",
        "Match spoken product names, aliases, colour, or specifications against this catalog: " + JSON.stringify(products.map((p, i) => ({ option: "Add to Cart " + (i + 1), name: p?.name, specifications: p?.specifications, description: p?.description }))),
        "If one product is a clear match, normalizedText MUST be its exact Add to Cart N option. Do not return the product name or an invented option.",
        "If multiple products match or no product matches confidently, ask which listed product they mean.",
      ].join("\n");
    }
    if (stage === "quantity") {
      return [
        "ACTIVE MINI STORE TASK: customer is giving a quantity for the already selected product.",
        "Extract the quantity from natural speech (for example 'do', 'two pieces', 'teen chahiye' => 2/2/3).",
        "normalizedText MUST contain only the integer quantity from 1 to 999. Never infer quantity when it was not stated; ask how many.",
      ].join("\n");
    }
    if (stage === "after_add") {
      return [
        "ACTIVE MINI STORE TASK: choose the next step.",
        "Map requests to add another product from this same catalog to exact text 'Add more from this section'.",
        "Map requests to proceed, finish shopping, or go ahead to exact text 'Continue'. If ambiguous, ask.",
      ].join("\n");
    }
  }
  if (prefix === "mini_cart") {
    if (stage === "action") {
      return [
        "ACTIVE CART TASK. Valid choices are exactly 'Checkout', 'Remove item', and 'Keep shopping'.",
        "Map natural equivalents: pay/place order/buy now => Checkout; delete/remove/change quantity => Remove item; browse more/continue shopping => Keep shopping.",
        "Do not select Checkout from a vague statement of interest; ask if the customer is not clearly instructing checkout.",
      ].join("\n");
    }
    if (stage === "update") {
      return [
        "ACTIVE CART TASK: customer identifies a cart line and optionally its new quantity.",
        "Normalize to the engine format '<1-based item number> <quantity>'. Quantity 0 means remove.",
        "Use the current cart in context to map spoken product names to the correct line number. Ask if item or quantity is ambiguous.",
      ].join("\n");
    }
    if (stage === "quantity") {
      return [
        "ACTIVE CART TASK: customer is giving the new quantity for the already selected cart line.",
        "normalizedText MUST contain only an integer from 0 to 999. Zero means remove. Ask if no clear quantity is spoken.",
      ].join("\n");
    }
  }
  if (node && MENU_TYPES.has(node.type)) {
    return [
      "ACTIVE MENU TASK: choose only from the options configured on this exact block.",
      "Configured options: " + JSON.stringify(c.options || c.items || []),
      "Understand synonyms and Hindi/Hinglish paraphrases, then return the exact configured option text in normalizedText.",
      "Never invent a new option. Ask a short clarification if more than one option could fit.",
    ].join("\n");
  }
  if (node && ["collect", "collect_number", "collect_email", "collect_phone", "collect_address", "product_search", "appointment", "order_status", "tracking_link"].includes(node.type)) {
    return [
      "ACTIVE DATA-COLLECTION TASK: identify the value the current block is asking for.",
      "Question: " + String(c.question || c.prompt || node.type),
      "Save the explicitly stated value to the configured field when possible. Do not replace the customer's full answer with an unrelated menu choice.",
      "If required information is missing or unclear, ask only for that missing information.",
    ].join("\n");
  }
  return "No special state handler is active. Interpret the customer's request against the actual flow and preserve the current flow's deterministic routing.";
}

function parseModelJson(value) {
  const text = String(value || "").replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

async function interpretVoiceIntent(flow, session, userText, provider = "sarvam") {
  const original = String(userText || "").trim().slice(0, 3500);
  const selectedProvider = provider === "sarvam" ? "sarvam" : "groq";
  const isSarvam = selectedProvider === "sarvam";
  const keyName = isSarvam ? "SARVAM_API_KEY" : "GROQ_API_KEY";
  const token = String(process.env[keyName] || "").trim();
  if (!token) throw new Error(`FlowBot voice intent is not configured (${keyName} missing).`);
  const current = activeNode(flow, session?.state);
  const allowedFields = new Set(["product", "product_name", "productSearch", "color", "colour", "size", "quantity", "category", "choice", "email", "phone", "address", "name", "orderId", "trackingId", "appointmentTime"]);
  for (const node of flow.nodes || []) {
    const c = node.config || {};
    if (typeof c.field === "string") allowedFields.add(c.field);
    if (typeof c.saveAs === "string") allowedFields.add(c.saveAs);
    for (const item of Array.isArray(c.variables) ? c.variables : []) if (item?.name) allowedFields.add(String(item.name));
  }
  const nodes = (flow.nodes || []).map(safeConfig);
  const system = [
    "You are FlowBot's expert multilingual WhatsApp conversation understanding engine.",
    "Understand spoken Hindi, English, Hinglish, Indian accents, informal grammar, transliterated Hindi, synonyms, incomplete sentences, and natural conversational references such as 'ye wala', 'same', 'aur ek', 'red wali', 'do piece'.",
    "Do semantic understanding, not keyword matching. Use the full conversation, current state, bot instructions, catalog and available flow blocks to resolve what the customer means.",
    "The customer message is a transcript and may contain speech recognition mistakes. Correct obvious ASR mistakes only when context makes the intended meaning clear; never silently invent a product, number, size, or instruction.",
    "You do NOT execute actions, call APIs, choose unconfigured destinations, or invent products/options. The deterministic FlowBot engine remains responsible for routing.",
    "Extract every explicitly stated detail in one turn (product, category, colour, size, quantity, and configured collection fields). Preserve existing session values unless the customer clearly changes them.",
    "For product requests, compare names, descriptions, specifications, categories and keywords across the real configured catalog blocks. Choose only a product/option that actually exists.",
    "If the customer asks for a product category, use the flow's existing configured menu choices; do not jump to an unrelated block.",
    "When a specific active state is provided below, obey its exact input format. normalizedText must be accepted by that existing engine state.",
    "Confidence is semantic confidence from 0 to 1. If confidence is below 0.65, or the meaning/action/product is ambiguous, set clarification to one concise question and do not guess.",
    "For payment, checkout, cancellation, order mutation, Shopify writes, external API/email, or handoff intents, set requiresConfirmation=true and ask for confirmation; do not trigger the action.",
    "Return ONLY JSON: {\"normalizedText\":string,\"variables\":object,\"clarification\":string|null,\"requiresConfirmation\":boolean,\"confidence\":number}.",
    "Only use variable keys from this allowlist: " + JSON.stringify([...allowedFields]),
    "Bot: " + String(flow.name || "WhatsApp bot"),
    "Recent conversation and business context: " + buildVoiceContext(flow, session),
    "Current block: " + JSON.stringify(safeConfig(current)),
    "Current state instructions:\n" + stateInstructions(flow, session, current),
    "All existing flow blocks and configured choices: " + JSON.stringify(nodes),
    "Active conversation state: " + String(session?.state || "starting"),
    "Current Mini Store cart: " + JSON.stringify((session?.miniStoreCart || []).map((line) => ({ name: line.name, quantity: line.quantity, price: line.price }))),
    "Existing variables: " + JSON.stringify(session?.vars || {}),
  ].join("\n");
  const response = await fetch(isSarvam ? "https://api.sarvam.ai/v2/chat/completions" : "https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: isSarvam
      ? { "api-subscription-key": token, "content-type": "application/json" }
      : { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELS[selectedProvider],
      temperature: 0,
      ...(isSarvam ? { reasoning_effort: null } : {}),
      max_tokens: 600,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: original }],
    }),
    signal: AbortSignal.timeout(18000),
  });
  if (!response.ok) throw new Error(`${selectedProvider} voice intent failed (${response.status}).`);
  const data = await response.json();
  const result = parseModelJson(data.choices?.[0]?.message?.content);
  const confidence = Math.max(0, Math.min(1, Number(result.confidence ?? 0.5) || 0));
  const variables = {};
  if (result.variables && typeof result.variables === "object" && !Array.isArray(result.variables)) {
    for (const [key, value] of Object.entries(result.variables)) {
      if (!allowedFields.has(key) || SECRET_KEY.test(key) || !/^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/.test(key)) continue;
      if (["string", "number", "boolean"].includes(typeof value)) variables[key] = String(value).slice(0, 200);
    }
  }
  const clarification = String(result.clarification || "").trim().slice(0, 500) || null;
  if (confidence < 0.65 && !clarification) {
    return { normalizedText: original, variables: {}, clarification: "Sorry, I didn't understand that clearly. Could you say it another way?", requiresConfirmation: false, confidence };
  }
  return {
    normalizedText: String(result.normalizedText || original).trim().slice(0, 1000) || original,
    variables,
    clarification,
    requiresConfirmation: result.requiresConfirmation === true,
    confidence,
  };
}

module.exports = { interpretVoiceIntent, activeNode, stateInstructions };
