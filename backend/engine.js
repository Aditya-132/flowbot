const { formatMemoryContext } = require("./ai-employee-memory");

// ============================================================
// FlowBot Engine — deterministic flowchart interpreter.
// NO AI anywhere. Used by live webhooks, simulator, and codegen.
// ============================================================

// Unresolved {vars} stay visible as {var} — clearer than silently printing the key.
const interp = (msg, vars) => String(msg || "").replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

// Control markers (Delay, Media) travel in the reply stream prefixed with a NUL
// so no human message can ever collide with one. server.js acts on them
// (pause / native media) and renders them as plain text on every other surface.
const CTRL = "\u0000";

const menuTypes = new Set(["menu", "clickable_menu", "quick_reply", "language", "lead_qualify", "interactive_list"]);
// What an AI Employee asks of a photo before answering. Deliberately plain: the
// employee's own instructions decide what matters, this only has to see accurately.
const EMPLOYEE_IMAGE_TASK = "Describe this photo for a colleague who cannot see it, in a few plain sentences. " +
  "Include the text, numbers, amounts, dates, names or product details that matter for answering them — " +
  "this is a description to work from, not a transcript of everything visible. " +
  "No headings or bullet points. If it is unclear or unreadable, say so instead of guessing.";

const systemMessages = require("./system-messages");

const collectConfig = {
  collect: { field: "field", question: "question", ack: "Got it." },
  collect_number: { field: "field", question: "Please share a number:", ack: "Got it." },
  collect_email: { fixedField: "email", question: "question", ack: "Thanks, I saved your email." },
  collect_phone: { fixedField: "phone", question: "question", ack: "Thanks, I saved your phone number." },
  collect_address: { fixedField: "address", question: "question", ack: "Thanks, I saved your address." },
  order_status: { fixedField: "orderId", question: "question", ack: "Thanks. Checking order {orderId}." },
  tracking_link: { fixedField: "trackingId", question: "question", ack: "Tracking link: {baseUrl}{trackingId}" },
  appointment: { fixedField: "appointmentTime", question: "question", ack: "Appointment request saved for {appointmentTime}." },
  feedback: { fixedField: "feedback", question: "question", ack: "Thanks for the feedback." },
};

/* ---------- HTTP Request (GET/POST/PUT/PATCH/DELETE) ----------
   Calls an external API mid-flow with {vars} interpolated into the URL,
   headers and body, then stores the response (optionally narrowed by a
   dot json-path) in a session variable. Used by the http_request block
   and the "api" step kind inside user-made custom blocks.
   Private/loopback hosts are blocked unless FLOWBOT_ALLOW_PRIVATE_URLS
   is set (exported bots calling their own local APIs can opt in). */

const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const PRIVATE_HOST = /^(localhost$|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0$|\[?::1\]?$|172\.(1[6-9]|2\d|3[01])\.)/i;

function jsonPathPick(obj, path) {
  return String(path).split(".").filter(Boolean).reduce((a, k) => (a == null ? undefined : a[k]), obj);
}

async function httpRequest(c, vars) {
  const method = HTTP_METHODS.has(String(c.method || "").toUpperCase()) ? String(c.method).toUpperCase() : "GET";
  const url = interp(c.url || "", vars);
  if (!/^https?:\/\//i.test(url)) return { ok: false, error: "URL must start with http(s)://" };
  let host;
  try { host = new URL(url).hostname; } catch { return { ok: false, error: "invalid URL" }; }
  if (PRIVATE_HOST.test(host) && !process.env.FLOWBOT_ALLOW_PRIVATE_URLS)
    return { ok: false, error: "private addresses are blocked" };
  const headers = {};
  for (const h of Array.isArray(c.headers) ? c.headers : []) {
    if (h && h.key) headers[interp(h.key, vars)] = interp(h.value ?? "", vars);
  }
  const body = method !== "GET" && c.body ? interp(c.body, vars) : undefined;
  if (body && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type"))
    headers["Content-Type"] = "application/json";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { method, headers, body, signal: ctrl.signal });
    const text = (await res.text()).slice(0, 65536);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    let value = text;
    try {
      const parsed = JSON.parse(text);
      const picked = c.jsonPath ? jsonPathPick(parsed, c.jsonPath) : parsed;
      value = picked === undefined ? "" : typeof picked === "object" ? JSON.stringify(picked) : String(picked);
    } catch { /* not JSON — keep the raw text */ }
    // WhatsApp message bodies cap out near 4096 chars — keep stored values safe to echo
    return { ok: true, value: String(value).slice(0, 3500) };
  } catch (e) {
    return { ok: false, error: e.name === "AbortError" ? "timeout" : "network error" };
  } finally {
    clearTimeout(timer);
  }
}

// Time Machine replay uses this stub instead of a real network call — replaying a
// past conversation must never re-fire a real HTTP request, re-append a sheet row,
// or re-send an email. Always "succeeds" so branching matches the common case.
const DRY_STUB = { ok: true, value: "[dry-run: network call skipped]" };

// Send an email directly over SMTP (e.g. Gmail + an App Password). The password
// lives only on the server with the bot and is never echoed to customers.
async function sendEmailSmtp(c, vars) {
  let nodemailer;
  try { nodemailer = require("nodemailer"); }
  catch { return { ok: false, error: "email module not installed" }; }
  const host = interp(c.host || "", vars).trim();
  const port = parseInt(c.port, 10) || 465;
  const user = interp(c.username || "", vars).trim();
  const pass = String(c.appPassword || "");
  const to = interp(c.to || "", vars).trim();
  if (!host || !user || !pass || !to)
    return { ok: false, error: "missing SMTP host / username / app password / recipient" };
  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // 465 = implicit TLS, 587 = STARTTLS
      auth: { user, pass },
      connectionTimeout: 10000, // don't let a bad host hang the flow
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    await transport.sendMail({
      from: interp(c.from || "", vars).trim() || user,
      to, // nodemailer accepts a comma-separated list
      subject: interp(c.subject || "", vars),
      text: interp(c.body || "", vars),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e && e.message ? e.message : "send failed").slice(0, 200) };
  }
}

/* ---------- AI Reply block ----------
   Optional and off by default: the deterministic flow is untouched unless the
   owner adds an AI Reply block. AI Reply uses FlowBot-managed Groq. Premium
   AI Takeover and AI Shopping Assistant may use Sarvam. Credentials stay server-side. */

const AI_PROVIDERS = new Set(["groq", "sarvam", "sarvam_glm", "anthropic", "openai", "gemini"]);
const AI_DEFAULT_MODELS = { groq: "openai/gpt-oss-120b", sarvam: "sarvam-105b", sarvam_glm: "glm5.3-flash", anthropic: "claude-haiku-4-5", openai: "gpt-5-mini", gemini: "gemini-2.5-flash-lite" };

// Log only diagnostic metadata. Never log prompts, conversation history, tokens, or response bodies.
function logAiDiagnostic(event, details = {}) {
  console.error("[FlowBot AI]", JSON.stringify({ event, ...details }));
}

function classifyAiHttpError(status, provider) {
  const prefix = String(provider || "AI").toUpperCase();
  if (status === 401 || status === 403) return `${prefix}_AUTH_ERROR`;
  if (status === 429) return `${prefix}_RATE_LIMIT`;
  if (status >= 500) return `${prefix}_PROVIDER_ERROR`;
  if (status === 413) return `${prefix}_PAYLOAD_TOO_LARGE`;
  return `${prefix}_HTTP_ERROR`;
}

async function aiReply(c, history, userText, vars, consumeQuota, providerOverride = "groq", requestOptions = {}) {
  const provider = AI_PROVIDERS.has(providerOverride) ? providerOverride : "groq";
  const model = AI_DEFAULT_MODELS[provider];
  const isSarvam = provider === "sarvam" || provider === "sarvam_glm";
  const keyName = isSarvam ? "SARVAM_API_KEY" : "GROQ_API_KEY";
  const token = String(process.env[keyName] || "").trim();
  if (!token) {
    const errorCode = `MISSING_${keyName}`;
    logAiDiagnostic(errorCode);
    return { ok: false, errorCode, error: `FlowBot AI is not configured on the server. Add ${keyName} in Vercel.` };
  }

  const rawSystem = interp(
    c.context || "You are a helpful WhatsApp business assistant. Be natural, friendly, conversational and factual. If you do not know a business-specific fact, say so plainly without promising an unconfigured human follow-up.",
    vars
  );
  // Sarvam-105B supports a 128K-token context window. Keep the prompt
  // ceiling around 100K estimated tokens (roughly 4 chars/token), leaving
  // room for conversation history and the 4K completion budget.
  // Preserve both the opening instructions and priority facts at the end.
  const maxSystemChars = Math.max(4000, Number(requestOptions.maxSystemChars) || 400000);
  const system = rawSystem.length > maxSystemChars
    ? `${rawSystem.slice(0, Math.floor(maxSystemChars * 0.55))}\\n\\n[Less relevant context omitted.]\\n\\n${rawSystem.slice(-Math.floor(maxSystemChars * 0.45))}`
    : rawSystem;
  // Per-feature limits: only AI Employee opts into tighter context and output budgets.
  const historyMessages = Math.max(0, Number.isFinite(Number(requestOptions.historyMessages)) ? Number(requestOptions.historyMessages) : 8);
  const historyChars = Math.max(100, Number(requestOptions.historyChars) || 900);
  const userChars = Math.max(200, Number(requestOptions.userChars) || 1500);
  const maxOutputTokens = Math.max(100, Number(requestOptions.maxTokens) || (provider === "sarvam_glm" ? 700 : 350));
  const msgs = [
    ...history.slice(-historyMessages).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").slice(0, historyChars),
    })),
    { role: "user", content: String(userText).slice(0, userChars) },
  ];
  const url = isSarvam ? "https://api.sarvam.ai/v2/chat/completions" : "https://api.groq.com/openai/v1/chat/completions";
  const headers = isSarvam
    ? { "api-subscription-key": token, "content-type": "application/json" }
    : { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  // General Sarvam features retain their existing 4K response allowance.
  // AI Employee opts into its explicit 350/650-token cap to control cost.
  const sarvamOutputLimit = requestOptions.enforceOutputLimit ? maxOutputTokens : (provider === "sarvam_glm" ? maxOutputTokens : 4000);
  const body = {
    model,
    messages: [{ role: "system", content: system }, ...msgs],
    max_tokens: isSarvam ? sarvamOutputLimit : 350,
    ...(isSarvam ? { reasoning_effort: "low" } : {}),
    temperature: 0.6,
  };
  // Token-budget accounting is an estimate, not a provider output cap.
  // Reserve a modest baseline before the call; provider usage is logged below.

  if (isSarvam && typeof consumeQuota === "function") {
    try {
      const estimatedInputTokens = Math.ceil((system.length + msgs.reduce((n, m) => n + String(m.content || "").length, 0)) / 4);
      const budget = await consumeQuota(estimatedInputTokens, sarvamOutputLimit);
      if (!budget?.allowed) {
        return { ok: false, quotaExceeded: true, errorCode: "SARVAM_TOKEN_BUDGET_EXCEEDED", error: "This account has reached its Sarvam AI token allowance." };
      }
    } catch (e) {
      logAiDiagnostic("SARVAM_TOKEN_BUDGET_CHECK_FAILED", { errorCode: String(e?.code || "UNKNOWN").slice(0, 40) });
      return { ok: false, quotaError: true, errorCode: "SARVAM_TOKEN_BUDGET_CHECK_FAILED", error: "AI usage limit could not be verified. Please try again shortly." };
    }
  } else if (consumeQuota) {
    try {
      const quota = await consumeQuota();
      if (!quota?.allowed) {
        const used = Number.isFinite(Number(quota?.used)) ? Number(quota.used) : 20;
        const limit = Number.isFinite(Number(quota?.limit)) ? Number(quota.limit) : 20;
        return { ok: false, quotaExceeded: true, error: `Daily AI limit reached (${used}/${limit}). Need more usage? Contact +91-7385041646.` };
      }
    } catch (e) {
      logAiDiagnostic("AI_QUOTA_CHECK_FAILED", {
        errorName: String(e?.name || "Error").slice(0, 40),
        errorCode: String(e?.code || e?.cause?.code || "UNKNOWN").slice(0, 40),
      });
      return { ok: false, quotaError: true, errorCode: "AI_QUOTA_CHECK_FAILED", error: "AI usage limit could not be verified. Please try again shortly." };
    }
  }

  const payload = JSON.stringify(body);
  const ctrl = new AbortController();
  // Leave headroom under Vercel's 60s function ceiling for parsing and response handling.
  const timer = setTimeout(() => ctrl.abort(), 50000);
  try {
    let res = await fetch(url, { method: "POST", headers, body: payload, signal: ctrl.signal });
    if (!res.ok) {
      const errorCode = classifyAiHttpError(res.status, provider);
      logAiDiagnostic("AI_PROVIDER_REQUEST_FAILED", {
        provider, errorCode, httpStatus: res.status,
        payloadChars: payload.length, systemChars: system.length, historyMessages: msgs.length - 1,
      });
      return { ok: false, errorCode, error: `HTTP ${res.status}` };
    }
    let data = await res.json();
    let choice = data.choices?.[0];
    let message = choice?.message || {};

    // AI Employee only: if Sarvam exhausts its first completion budget,
    // reserve only the incremental tokens and retry once with a larger cap.
    // This avoids paying the larger allowance on ordinary short replies.
    if (isSarvam && requestOptions.autoExpandOnLength && choice?.finish_reason === "length") {
      // Keep the retry ceiling above the initial budget. The previous
      // 1200-token hard cap made retries impossible when the first request
      // already used 1400 tokens, causing empty replies on long answers.
      const retryMaxTokens = Math.min(
        Math.max(sarvamOutputLimit + 250, Number(requestOptions.retryMaxTokens) || 1200),
        1200
      );
      const additionalTokens = retryMaxTokens - sarvamOutputLimit;
      let retryAllowed = true;
      if (typeof consumeQuota === "function" && additionalTokens > 0) {
        try {
          const extraBudget = await consumeQuota(0, additionalTokens);
          retryAllowed = Boolean(extraBudget?.allowed);
        } catch (e) {
          retryAllowed = false;
          logAiDiagnostic("SARVAM_OUTPUT_RETRY_BUDGET_FAILED", {
            errorCode: String(e?.code || "UNKNOWN").slice(0, 40),
          });
        }
      }
      if (retryAllowed && additionalTokens > 0) {
        logAiDiagnostic("SARVAM_OUTPUT_LENGTH_RETRY", {
          initialLimit: sarvamOutputLimit,
          retryLimit: retryMaxTokens,
        });
        const retryPayload = JSON.stringify({ ...body, max_tokens: retryMaxTokens });
        const retryRes = await fetch(url, { method: "POST", headers, body: retryPayload, signal: ctrl.signal });
        if (retryRes.ok) {
          data = await retryRes.json();
          choice = data.choices?.[0];
          message = choice?.message || {};
        } else {
          logAiDiagnostic("SARVAM_OUTPUT_LENGTH_RETRY_FAILED", { httpStatus: retryRes.status });
        }
      } else {
        logAiDiagnostic("SARVAM_OUTPUT_LENGTH_RETRY_SKIPPED", {
          reason: "incremental token budget unavailable",
          initialLimit: sarvamOutputLimit,
        });
      }
    }
    // Sarvam can return HTTP 200 with empty message.content. The previous
    // retry reused the original (possibly exhausted) token cap, so broad
    // requests could fail twice without getting any additional output room.
    const hasVisibleContent = (m) => {
      const value = m?.content;
      if (typeof value === "string") return Boolean(value.trim());
      if (Array.isArray(value)) return value.some((part) =>
        typeof part === "string" ? Boolean(part.trim()) : Boolean(part && typeof part.text === "string" && part.text.trim())
      );
      return Boolean(typeof m?.refusal === "string" && m.refusal.trim());
    };
    if (isSarvam && !hasVisibleContent(message)) {
      const previousLimit = Number(body.max_tokens) || sarvamOutputLimit;
      // Empty replies may occur when reasoning consumes the initial budget.
      // Retry with a genuinely larger allowance, even when the first cap >1200.
      const emptyRetryLimit = Math.max(previousLimit + 250, 900);
      const emptyRetryExtra = Math.max(0, emptyRetryLimit - previousLimit);
      let emptyRetryAllowed = true;
      if (typeof consumeQuota === "function" && emptyRetryExtra > 0) {
        try {
          const extra = await consumeQuota(0, emptyRetryExtra);
          emptyRetryAllowed = Boolean(extra?.allowed);
        } catch (e) {
          emptyRetryAllowed = false;
          logAiDiagnostic("SARVAM_EMPTY_REPLY_RETRY_BUDGET_FAILED", {
            errorCode: String(e?.code || "UNKNOWN").slice(0, 40),
          });
        }
      }
      logAiDiagnostic("SARVAM_EMPTY_REPLY_RETRY", {
        finishReason: String(choice?.finish_reason || "UNKNOWN").slice(0, 40),
        completionTokens: Number.isFinite(Number(data.usage?.completion_tokens)) ? Number(data.usage.completion_tokens) : null,
        retryLimit: emptyRetryLimit,
        retryAllowed: emptyRetryAllowed,
      });
      if (emptyRetryAllowed && emptyRetryExtra > 0) {
        const retryPayload = JSON.stringify({ ...body, max_tokens: emptyRetryLimit });
        try {
          res = await fetch(url, { method: "POST", headers, body: retryPayload, signal: ctrl.signal });
          if (!res.ok) {
            logAiDiagnostic("SARVAM_EMPTY_REPLY_RETRY_FAILED", { httpStatus: res.status });
          } else {
            data = await res.json();
            choice = data.choices?.[0];
            message = choice?.message || {};
          }
        } catch (e) {
          logAiDiagnostic("SARVAM_EMPTY_REPLY_RETRY_FAILED", {
            errorCode: String(e?.code || e?.name || "UNKNOWN").slice(0, 40),
          });
        }
      } else {
        logAiDiagnostic("SARVAM_EMPTY_REPLY_RETRY_SKIPPED", { reason: "incremental token budget unavailable" });
      }
    }
    // OpenAI-compatible providers may return content as a string or an array
    // of typed text parts. Normalize both before declaring a successful HTTP
    // response unusable. Never expose reasoning_content to the customer.
    const content = message.content;
    const normalizedContent = typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part.text === "string") return part.text;
          return "";
        }).join("")
        : "";
    const refusal = typeof message.refusal === "string" ? message.refusal.trim() : "";
    const text = (normalizedContent.trim() || refusal).trim();
    if (isSarvam && typeof consumeQuota === "function") {
      const usage = data.usage || {};
      const cachedInputTokens = Number(
        usage.prompt_tokens_details?.cached_tokens ??
        usage.input_tokens_details?.cached_tokens ??
        usage.prompt_tokens_details?.cache_read_input_tokens ??
        usage.cached_input_tokens ??
        usage.cached_tokens ??
        0
      );
      if (Number.isFinite(cachedInputTokens) && cachedInputTokens > 0) {
        try { await consumeQuota(0, 0, cachedInputTokens); }
        catch (e) {
          logAiDiagnostic("SARVAM_CACHE_USAGE_RECORD_FAILED", {
            errorCode: String(e?.code || "UNKNOWN").slice(0, 40),
          });
        }
      }
    }
    if (!text) {
      logAiDiagnostic("AI_PROVIDER_EMPTY_REPLY", {
        provider,
        model,
        finishReason: String(choice?.finish_reason || "UNKNOWN").slice(0, 40),
        completionTokens: Number.isFinite(Number(data.usage?.completion_tokens)) ? Number(data.usage.completion_tokens) : null,
        contentLength: normalizedContent.length,
        contentType: Array.isArray(content) ? "array" : typeof content,
        hasRefusal: Boolean(refusal),
        hasReasoningContent: Boolean(message.reasoning_content),
        messageKeys: Object.keys(message).slice(0, 12),
        choiceCount: Array.isArray(data.choices) ? data.choices.length : 0,
      });
      return { ok: false, errorCode: `${provider.toUpperCase()}_EMPTY_REPLY`, error: "empty reply" };
    }
    return { ok: true, text: text.slice(0, 3500) };
  } catch (e) {
    const timedOut = e?.name === "AbortError";
    const networkCode = String(e?.code || e?.cause?.code || "");
    const errorCode = timedOut ? `${provider.toUpperCase()}_TIMEOUT`
      : ["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(networkCode) ? `${provider.toUpperCase()}_NETWORK_ERROR`
      : `${provider.toUpperCase()}_REQUEST_ERROR`;
    logAiDiagnostic("AI_PROVIDER_REQUEST_EXCEPTION", {
      provider, errorCode,
      errorName: String(e?.name || "Error").slice(0, 40),
      networkCode: networkCode.slice(0, 40) || "UNKNOWN",
      payloadChars: payload.length,
      systemChars: system.length,
      historyMessages: msgs.length - 1,
    });
    return { ok: false, errorCode, error: timedOut ? "timeout" : "network error" };
  } finally {
    clearTimeout(timer);
  }
}

function firstEdge(flow, id, port) {
  return flow.edges.find((x) => x.from === id && x.fromPort === port);
}

function getNext(flow, byId, id, port) {
  const e = firstEdge(flow, id, port);
  return e ? byId[e.to] : null;
}

function fieldName(node) {
  const meta = collectConfig[node.type];
  if (meta?.fixedField) return meta.fixedField;
  return node.config.field || "value";
}

/* ---------- auto-collect for missing variables ----------
   If a block is about to show a {var} nobody collected yet, the bot
   first asks for it, saves the answer, then re-runs the block. */
const SCAN_KEYS = ["message", "prompt", "question", "caption", "title", "openMessage", "closedMessage", "trueMessage", "falseMessage", "url", "code", "note", "value", "body", "amount"];

const prettyVar = (k) =>
  String(k).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

const askFor = (k) => `Before we continue — please share your ${prettyVar(k)}:`;

function missingVar(node, vars) {
  const c = node.config || {};
  // vars this block fills in by itself — never ask the user for these
  const own = new Set();
  if (collectConfig[node.type]) own.add(fieldName(node));
  if (node.type === "csat") own.add(c.field || "rating");
  if (node.type === "set_variable") own.add(c.field || "value");
  if (node.type === "global_variables" && Array.isArray(c.variables)) {
    for (const entry of c.variables) if (entry?.name) own.add(String(entry.name).trim());
  }
  if (node.type === "math_operations") own.add(c.saveAs || "result");
  if (node.type === "save_note") own.add(c.field || "note");
  if (node.type === "http_request") {
    own.add(c.saveAs || "apiResult").add((c.saveAs || "apiResult") + "_error");
  }
  if (menuTypes.has(node.type)) {
    own.add("choice").add(`${node.type}_choice`);
    if (node.type === "language") own.add("language");
  }
  for (const key of SCAN_KEYS) {
    const s = c[key];
    if (typeof s !== "string") continue;
    for (const m of s.matchAll(/\{(\w+)\}/g)) {
      const k = m[1];
      if (vars[k] === undefined && c[k] === undefined && !own.has(k)) return k;
    }
  }
  // Payment Gateway: the amount (scanned above) and the description may use {vars} collected earlier
  if (node.type === "payment_gateway" && typeof c.description === "string") {
    for (const m of c.description.matchAll(/\{(\w+)\}/g)) if (vars[m[1]] === undefined && c[m[1]] === undefined) return m[1];
  }
  // a condition on a variable nobody set yet should ask, not silently branch false
  if (node.type === "condition") {
    const f = c.field || "value";
    if (vars[f] === undefined && !own.has(f)) return f;
  }
  // custom blocks: auto-collect {vars} referenced by steps that no step in the
  // block ever provides itself — same convenience plain blocks already get, so
  // {name} & co. get asked up front instead of printing literally (or being
  // pulled in confusingly by a later plain block).
  if (node.type === "custom" && Array.isArray(c.steps)) {
    const provided = new Set();
    for (const s of c.steps) {
      if (s.kind === "ask" || s.kind === "set") provided.add(s.field || "value");
      if (s.kind === "api") provided.add(s.field || "apiResult").add((s.field || "apiResult") + "_error");
    }
    const STEP_SCAN = ["message", "question", "value", "url", "body", "prompt", "successMessage", "errorMessage", "greeting", "context", "ack"];
    const scan = (str) => {
      if (typeof str !== "string") return null;
      for (const m of str.matchAll(/\{(\w+)\}/g)) if (vars[m[1]] === undefined && !provided.has(m[1])) return m[1];
      return null;
    };
    for (const s of c.steps) {
      for (const key of STEP_SCAN) { const hit = scan(s[key]); if (hit) return hit; }
      if (Array.isArray(s.options)) for (const o of s.options) { const hit = scan(o); if (hit) return hit; }
      if (Array.isArray(s.headers)) for (const h of s.headers) { const hit = scan(h?.key) || scan(h?.value); if (hit) return hit; }
    }
  }
  return null;
}

/* ---------- user-made custom blocks ----------
   A custom block is a list of deterministic steps stored in its config:
     { kind: "say",    message }
     { kind: "set",    field, value }
     { kind: "ask",    question, field, validate: text|number|email|phone, ack? }
     { kind: "api",    method, url, headers[], body, field, jsonPath, errorMessage }
     { kind: "ai",     provider, apiKey, model, baseUrl, context, greeting, errorMessage }
     { kind: "choice", prompt, options[] }  → branches to output port = option index
   Steps run in order; ask/ai/choice pause for the user's reply (ai chats
   until the customer types 0, then the remaining steps continue). */

async function runCustomSteps(node, session, out, startIdx, interpFn, optionPromptFn, dryRun, hooks, sys) {
  const steps = (node.config && Array.isArray(node.config.steps) ? node.config.steps : []);
  for (let i = startIdx; i < steps.length; i++) {
    const s = steps[i] || {};
    if (s.kind === "say") {
      out.push(interpFn(s.message, session.vars));
    } else if (s.kind === "set") {
      session.vars[s.field || "value"] = interpFn(s.value || "", session.vars);
    } else if (s.kind === "api") {
      const r = dryRun ? DRY_STUB : await httpRequest(s, session.vars);
      const field = s.field || "apiResult";
      if (r.ok) {
        session.vars[field] = r.value;
        if (s.successMessage) out.push(interpFn(s.successMessage, session.vars));
      } else {
        session.vars[field + "_error"] = r.error;
        out.push(interpFn(s.errorMessage || "Sorry, I couldn't fetch that right now.", session.vars));
      }
    } else if (s.kind === "ask") {
      out.push(interpFn(s.question || "Please share:", session.vars));
      session.state = `step|${node.id}|${i}`;
      return true; // waiting for the user's answer
    } else if (s.kind === "ai") {
      out.push(interpFn(s.greeting || "🤖 You're chatting with our AI assistant now. Ask anything — type 0 to continue.", session.vars));
      session.state = `step|${node.id}|${i}`;
      return true; // AI chat mode until the customer types 0
    } else if (s.kind === "choice") {
      out.push(optionPromptFn({ prompt: s.prompt, options: s.options }, session.vars));
      session.state = `step|${node.id}|${i}`;
      return true;
    }
  }
  return false; // ran to the end without pausing
}

// Each validator is handed the flow's own wording; module scope has no flow of its own.
const ASK_VALIDATORS = {
  number: (t, sys) => {
    const m = t.match(/\d+/);
    return m ? { value: m[0] } : { error: sys("collect.invalidNumber") };
  },
  email: (t, sys) =>
    /^\S+@\S+\.\S+$/.test(t) ? { value: t } : { error: sys("collect.invalidEmail") },
  phone: (t, sys) =>
    t.replace(/\D/g, "").length >= 7 ? { value: t } : { error: sys("collect.invalidPhoneAsk") },
};

function buildOptionPrompt(c, vars, fallback, sys) {
  const options = c.options || [];
  const lines = options.map((o, i) => `${i + 1}. ${o}`).join("\n");
  return `${interp(c.prompt || fallback, vars)}\n\n${lines}\n\n${sys("menu.replyWithNumber")}`;
}


// A customer gets at most five photographs in one message; more than that reads as
// spam and takes a minute to load on a phone. The rest wait in the session until
// they say yes, so nobody is shown a wall of products they did not ask for.
const SALES_PHOTO_BATCH = 5;



/** Anything that means "I am done shopping", in the middle of a sentence or alone. */
function wantsCheckout(text) {
  const said = String(text || "").trim().toLowerCase();
  if (!said || said.length > 80) return false;
  return /\b(check ?out|view (?:my |the )?cart|see (?:my |the )?cart|open (?:my |the )?cart|show (?:my |the )?cart|my cart|my bag|my basket|place (?:the |my )?order|pay now|proceed to pay|complete (?:my |the )?order)\b/i.test(said)
    || /^(cart|basket|checkout)$/i.test(said);
}

/** "Add to Cart 2", or "add the faux-fur collar coat" — both mean the same thing. */
function pickSalesProduct(session, text) {
  const offer = (Array.isArray(session.salesCartOffer) ? session.salesCartOffer : []).filter(Boolean);
  if (!offer.length) return null;
  const said = String(text || "").trim();
  const numbered = /^add to cart\s*(\d+)?$/i.exec(said);
  if (numbered) {
    const list = Array.isArray(session.salesCartOffer) ? session.salesCartOffer : [];
    return list[(Number(numbered[1]) || 1) - 1] || null;
  }
  if (!/^(add|take|buy|order|i(?:'| w)?ll take|put)\b/i.test(said)) return null;
  const sales = require("./ai-sales");
  // Longest name first: "Wool Scarf" should not win over "Tartan Wool Scarf — Red".
  return [...offer].sort((a, b) => b.name.length - a.name.length)
    .find((item) => sales.mentions(said, item.name)) || null;
}

function pushSalesPhotos(out, session, products, sys) {
  const batch = products.slice(0, SALES_PHOTO_BATCH);
  // Card, then the line about that card with its button. A shop assistant hands you
  // one thing at a time and says why; five photographs after five paragraphs makes
  // the customer do the matching themselves.
  const offered = (Array.isArray(session.salesCartOffer) ? session.salesCartOffer : []).length;
  batch.forEach((product, i) => {
    out.push(`${CTRL}MEDIA:${JSON.stringify({ mediaType: "image", url: product.image, caption: product.caption })}`);
    const line = String(product.blurb || "").trim();
    if (product.price == null) {
      if (line) out.push(line);
    } else {
      out.push(`\u2063MENU:${JSON.stringify({ prompt: line || "Add this product to your cart?", options: [`Add to Cart ${offered + i + 1}`] })}`);
    }
    (session.salesShown ??= {})[product.key] = true;
  });
  // Numbering runs across the conversation, not per message: a customer scrolling back
  // to "Add to Cart 2" from three messages ago means the product that was number 2.
  session.salesCartOffer = (Array.isArray(session.salesCartOffer) ? session.salesCartOffer : [])
    .concat(batch.map((product) => (product.price == null ? null : {
      key: product.key, name: product.name, price: product.price, currency: product.currency,
      specifications: product.specifications, description: product.description, image: product.image,
    })))
    .slice(-40);
  const rest = products.slice(SALES_PHOTO_BATCH);
  if (rest.length) {
    session.salesPhotoQueue = rest;
    out.push(String(sys("sales.showMore") || "").replace("{count}", String(rest.length)));
  } else {
    delete session.salesPhotoQueue;
  }
  return batch.length;
}

/**
 * One sales reply, laid out: what it says first, then a card per product it named,
 * then whatever it closes with.
 */
function pushSalesReply(out, session, flow, reply, customerText, sys) {
  const sales = require("./ai-sales");
  // When the employee used its tool, it has already said which products to show.
  // Reading the reply for names is the fallback for a turn that did not use it.
  const chosen = Array.isArray(session.salesActionShow) ? session.salesActionShow : null;
  delete session.salesActionShow;
  const named = (chosen || sales.productImages(flow.nodes || [], reply, { max: 0 }))
    // A card already sent this conversation is noise the second time, unless the
    // customer asked about that product themselves.
    .filter((product) => !session.salesShown?.[product.key] || sales.mentions(customerText, product.name));
  if (!named.length) {
    out.push(reply);
    return;
  }
  const parts = sales.splitForCards(reply, named);
  if (parts.intro) out.push(parts.intro);
  pushSalesPhotos(out, session, named.map((product) => ({ ...product, blurb: parts.blurb(product.name) })), sys);
  if (parts.outro) out.push(parts.outro);
}

/** "yes", "haan", "show more" — a bare agreement, not a new question. */
function wantsMorePhotos(text) {
  const t = String(text || "").trim().toLowerCase().replace(/[!.?]+$/, "");
  if (!t || t.length > 24) return false;
  return /^(y|yes|yeah|yep|yup|sure|ok|okay|please|yes please|go on|more|show|show more|show them|see more|all|next|haan|han|ha|haa|dikhao|dikha do|aur dikhao|si|sí|oui|ya|sim|hai|是|はい|네)$/.test(t);
}

function miniStoreCartText(c, lines, sys) {
  const items = Array.isArray(lines) ? lines : [];
  if (!items.length) return sys("cart.emptyBasket");
  const rows = items.map((line, i) =>
    `${i + 1}. ${line.name} × ${line.quantity} — ${line.currency || c.currency || "₹"}${(line.price * line.quantity).toFixed(2)}`
  );
  const total = Math.round(items.reduce((sum, line) => sum + line.price * line.quantity, 0) * 100) / 100;
  return [interp(c.title || sys("cart.title"), {}), ...rows, "", `Subtotal: ${c.currency || items[0]?.currency || "₹"}${total.toFixed(2)}`].join("\n");
}

function catalogText(c, vars) {
  const items = c.items || [];
  const lines = items.map((p, i) => {
    const price = p.price ? ` — ${interp(p.price, vars)}` : "";
    return `${i + 1}. ${interp(p.name, vars)}${price}`;
  });
  return `${interp(c.title || "Catalog", vars)}\n\n${lines.join("\n")}`;
}

function productText(c, vars) {
  const parts = [
    interp(c.name || "Product", vars),
    c.price ? `Price: ${interp(c.price, vars)}` : "",
    c.description ? interp(c.description, vars) : "",
    c.link ? interp(c.link, vars) : "",
  ].filter(Boolean);
  return parts.join("\n");
}

function isOpenNow(c) {
  // Store and display the business's original local hours. Convert only the
  // current instant into the selected IANA timezone for the comparison.
  const timezone = String(c.timezone || "Asia/Kolkata").trim() || "Asia/Kolkata";
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
  } catch {
    // A typo/unsupported zone should not crash message processing.
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
  }
  const part = (type) => Number(parts.find((item) => item.type === type)?.value || 0);
  const currentMinutes = part("hour") * 60 + part("minute");
  const toMinutes = (timeValue, fallbackHour) => {
    const match = /^(\d{1,2}):([0-5]\d)$/.exec(String(timeValue || ""));
    if (match && Number(match[1]) >= 0 && Number(match[1]) <= 23)
      return Number(match[1]) * 60 + Number(match[2]);
    const hour = Number(fallbackHour);
    return (Number.isFinite(hour) ? Math.min(23, Math.max(0, hour)) : 9) * 60;
  };
  const start = toMinutes(c.startTime, c.startHour ?? 9);
  const end = toMinutes(c.endTime, c.endHour ?? 18);
  if (start === end) return true;
  if (start < end) return currentMinutes >= start && currentMinutes < end;
  return currentMinutes >= start || currentMinutes < end;
}

/**
 * Handle one incoming message against a flow.
 * Async because http_request blocks / api steps call external APIs mid-flow.
 * @param {object} flow     {nodes:[{id,type,config}], edges:[{from,fromPort,to}]}
 * @param {string} text     incoming message body
 * @param {object} session  mutable {state, vars}
 * @param {string[]} [trace]  optional — collects the id of every block executed
 * @param {boolean} [dryRun]  optional — Time Machine replay: skip real HTTP/email side
 *                            effects (http_request, send_email, custom api steps)
 * @param {object} [hooks]    optional — payment hooks {createPayment, paymentStatus, cancelPayment}
 *                            supplied by the host (server.js). Without them a Payment Gateway
 *                            block takes its "failed" branch, so exported bots keep working.
 * @returns {Promise<string[]>}  bot replies
 */
async function handleMessage(flow, text, session, trace, dryRun, hooks) {
  // drop empty strings so optional messages (blank condition/hours text) never
  // reach the provider — WhatsApp APIs reject empty bodies
  const replies = (await processMessage(flow, text, session, trace, dryRun, hooks)).map((r) => String(r ?? "").trim()).filter(Boolean);
  // Keep AI Takeover in control even when a selected block reaches a dead end.
  if (session.aiTakeoverNodeId && !session.state) session.state = `takeover|${session.aiTakeoverNodeId}`;
  // never leave the customer on silence when a branch dead-ends
  if (!replies.length) replies.push("✅ That's all for now. Send any message to start over.");
  return replies;
}

async function processMessage(flow, text, session, trace, dryRun, hooks) {
  // What FlowBot says on its own behalf, in the owner's wording when they wrote one.
  const sys = systemMessages.resolver(flow);
  const optionPrompt = (c, vars, fallback = sys("menu.chooseOption")) => buildOptionPrompt(c, vars, fallback, sys);
  const out = [];
  const businessHoursNode = (flow.nodes || []).find((item) => item.type === "business_hours" && item.config?.timezone);
  let businessTimezone = String(businessHoursNode?.config?.timezone || "Asia/Kolkata").trim();
  try { new Intl.DateTimeFormat("en-US", { timeZone: businessTimezone }).format(new Date()); }
  catch { businessTimezone = "Asia/Kolkata"; }
  const byId = Object.fromEntries(flow.nodes.map((n) => [n.id, n]));
  const next = (id, port) => getNext(flow, byId, id, port);

  async function continueOrEnd(node, port = 0) {
    const nx = next(node.id, port);
    if (nx) await runFrom(nx);
    else session.state = null;
  }

  async function runFrom(node) {
    let cur = node;
    let guard = 0;
    while (cur && guard++ < 80) {
      const c = cur.config || {};
      if (trace) trace.push(cur.id);

      const need = missingVar(cur, session.vars);
      if (need) {
        out.push(askFor(need));
        session.state = `ask|${cur.id}|${need}`;
        return;
      }

      if (menuTypes.has(cur.type)) {
        session.miniStoreLastMenu = cur.id;
        const prompt = optionPrompt(c, session.vars);
        // Invisible marker lets WhatsApp adapters distinguish this dedicated
        // block from legacy numbered menus without changing the visible copy.
        out.push(cur.type === "clickable_menu"
          ? `\u2063MENU:${JSON.stringify({
              prompt: interp(c.prompt || sys("menu.chooseOption"), session.vars),
              options: (c.options || []).map((o) => interp(o, session.vars)),
              twilioContentSid: String(c.twilioContentSid || "").trim(),
            })}`
          : prompt);
        session.state = cur.id;
        return;
      }

      if (cur.type === "image_reader") {
        out.push(interp(c.prompt || "Please send a photo and I'll take a look.", session.vars));
        session.state = cur.id;
        session.imageTries = 0;
        return;
      }

      if (collectConfig[cur.type]) {
        // AI Takeover may already have collected this value conversationally.
        // Reuse it instead of asking the customer the same question again.
        const field = fieldName(cur);
        if (session.vars[field] != null && String(session.vars[field]).trim() !== "") {
          cur = next(cur.id, 0);
          continue;
        }
        out.push(interp(c.question || collectConfig[cur.type].question || "Please share the details:", session.vars));
        session.state = cur.id;
        return;
      }

      switch (cur.type) {
        case "welcome":
        case "text":
        case "return_policy":
        case "shipping_info":
        case "review_request":
        case "abandoned_cart":
        case "booking_confirm":
          out.push(interp(c.message, session.vars));
          cur = next(cur.id, 0);
          break;

        case "faq": {
          // Keep configured trigger keywords internal; never expose them in chat.
          out.push(sys("faq.prompt"));
          session.state = cur.id;
          return;
        }

        case "link":
          out.push(`${interp(c.message || "Open this link:", session.vars)}\n${interp(c.url, session.vars)}`);
          cur = next(cur.id, 0);
          break;

        case "image":
          out.push(`${interp(c.caption || "Image:", session.vars)}\n${interp(c.url, session.vars)}`);
          cur = next(cur.id, 0);
          break;

        case "media": {
          // Emit a control marker; providers with native media (Meta) send a real
          // image/video/doc, everyone else falls back to a caption + link (server.js).
          const spec = { mediaType: c.mediaType || "image", url: interp(c.url || "", session.vars), caption: interp(c.caption || "", session.vars) };
          out.push(`${CTRL}MEDIA:${JSON.stringify(spec)}`);
          cur = next(cur.id, 0);
          break;
        }

        case "coupon":
          out.push(`${interp(c.message || "Use this coupon:", session.vars)}\nCode: ${interp(c.code, session.vars)}`);
          cur = next(cur.id, 0);
          break;

        case "payment_gateway": {
          // Creates a real payment link on the OWNER's own gateway (Razorpay / Stripe) through the host's
          // hooks, then waits. The gateway webhook (or the customer's next message) resumes the flow:
          // port 0 = paid, port 1 = failed / expired / cancelled.
          const amount = interp(c.amount, session.vars);
          if (dryRun) {
            // Time Machine replay never creates a link; it assumes the payment succeeded
            session.vars.payment_status = "paid";
            session.vars.payment_amount = amount;
            out.push(interp(c.paidMessage || "✅ Payment received. Thank you!", session.vars));
            cur = next(cur.id, 0);
            break;
          }
          const fail = (why) => {
            session.vars.payment_status = "failed";
            session.vars.payment_error = why;
            out.push(interp(c.failedMessage || "Sorry, we couldn't process the payment. Please try again later.", session.vars));
            cur = next(cur.id, 1);
          };
          if (!hooks || !hooks.createPayment) { fail("payments not available here"); break; }
          const r = await hooks.createPayment({
            nodeId: cur.id,
            amount,
            currency: c.currency,
            description: interp(c.description || "Payment", session.vars),
            expiryMinutes: c.expiryMinutes,
          });
          if (!r || !r.ok) { fail((r && r.error) || "could not create payment"); break; }
          session.pay = { id: r.id, url: r.url, node: cur.id };
          session.vars.payment_id = r.id;
          session.vars.payment_status = "pending";
          session.vars.payment_amount = r.amountLabel || amount;
          out.push([
            interp(c.message || "Please complete your payment:", session.vars),
            r.amountLabel ? `Amount: ${r.amountLabel}` : "",
            r.url,
            r.simulated ? "(test mode — no real money moves)" : "",
            "I'll continue automatically once the payment is received. Type 0 to cancel.",
          ].filter(Boolean).join("\n"));
          session.state = `pay|${cur.id}`;
          return;
        }

        case "order_billing": {
          const configuredLists = Array.isArray(c.lists) && c.lists.length
            ? c.lists
            : [{ id: "default", name: c.listName || "Items", items: c.items || [] }];
          const lists = configuredLists.map((list, index) => ({
            id: String(list.id || `list_${index + 1}`),
            name: String(interp(list.name || `List ${index + 1}`, session.vars)),
            items: (Array.isArray(list.items) ? list.items : []).slice(0, 100).map((item) => ({
              name: interp(item.name || "Item", session.vars),
              priceShown: Number(String(interp(item.priceShown ?? item.price ?? 0, session.vars)).replace(/[^\d.-]/g, "")),
              priceUsed: Number(String(interp(item.priceUsed ?? item.price ?? 0, session.vars)).replace(/[^\d.-]/g, "")),
            })).filter((item) => item.name.trim() && Number.isFinite(item.priceShown) && item.priceShown >= 0 && Number.isFinite(item.priceUsed) && item.priceUsed >= 0),
          })).filter((list) => list.items.length);
          if (!lists.length) {
            out.push(sys("error.orderMenuInvalid"));
            cur = next(cur.id, 0);
            break;
          }
          const cart = session.orderBilling || { lines: [], total: 0 };
          cart.node = cur.id;
          cart.lists = lists;
          cart.currency = cart.currency || c.currency || "₹";
          cart.pending = null;
          const routeField = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(c.entryListVariable || "order_list"))
            ? String(c.entryListVariable || "order_list") : "order_list";
          const requestedList = String(session.vars[routeField] ?? "").trim().toLowerCase();
          delete session.vars[routeField];
          const routedIndex = lists.findIndex((list) =>
            list.id.toLowerCase() === requestedList || list.name.trim().toLowerCase() === requestedList);
          cart.listIndex = routedIndex >= 0 ? routedIndex : 0;
          session.orderBilling = cart;
          session.vars.total = cart.total;
          session.vars.item_list = cart.lines.map((line, i) =>
            `${i + 1}. ${line.category ? line.category + " — " : ""}${line.name} × ${line.quantity} = ${line.currency || cart.currency}${line.subtotal}`
          ).join("\n");
          const showLists = () => `\u2063MENU:${JSON.stringify({
            prompt: "📂 Choose a category:",
            options: lists.map((list) => list.name),
          })}`;
          const showProducts = () => [
            interp(c.prompt || `🛍️ ${lists[cart.listIndex].name} — choose an item:`, session.vars),
            ...lists[cart.listIndex].items.map((item, i) => `${i + 1}. ${item.name} — ${cart.currency}${item.priceShown}`),
            "Reply with the item number.",
          ].join("\n");
          if (lists.length > 1 && routedIndex < 0) {
            out.push(showLists());
            session.state = `order|${cur.id}|list_select`;
          } else {
            out.push(showProducts());
            session.state = `order|${cur.id}|select`;
          }
          return;
        }

        case "payment_link":
          out.push(`${interp(c.message || "Payment link:", session.vars)}\n${interp(c.url, session.vars)}`);
          cur = next(cur.id, 0);
          break;

        case "location":
          out.push(
            [
              `📍 ${interp(c.title || "Our address", session.vars)}`,
              interp(c.address, session.vars),
              c.mapsUrl ? `🗺️ Directions: ${interp(c.mapsUrl, session.vars)}` : "",
            ].filter(Boolean).join("\n")
          );
          cur = next(cur.id, 0);
          break;

        case "contact_card":
          out.push(
            [
              `📇 ${interp(c.title || "Contact us", session.vars)}`,
              c.phone ? `📞 ${interp(c.phone, session.vars)}` : "",
              c.email ? `📧 ${interp(c.email, session.vars)}` : "",
              c.website ? `🌐 ${interp(c.website, session.vars)}` : "",
            ].filter(Boolean).join("\n")
          );
          cur = next(cur.id, 0);
          break;

        case "product_card":
          out.push(productText(c, session.vars));
          cur = next(cur.id, 0);
          break;

        case "catalog":
          out.push(catalogText(c, session.vars));
          cur = next(cur.id, 0);
          break;

        case "store_catalog": {
          const products = (Array.isArray(c.products) ? c.products : []).slice(0, 100);
          if (!products.length) {
            out.push(sys("error.storeCatalogEmpty"));
            cur = next(cur.id, 0);
            break;
          }
          session.miniStoreLastCatalog = cur.id;
          for (let i = 0; i < products.length; i++) {
            const p = products[i] || {};
            const name = interp(p.name || "Product", session.vars);
            const details = [
              `🛍️ ${name}`,
              `Price: ${c.currency || "₹"}${interp(String(p.price ?? 0), session.vars)}`,
              p.specifications ? `Specs: ${interp(p.specifications, session.vars)}` : "",
              p.description ? interp(p.description, session.vars) : "",
            ].filter(Boolean).join("\n");
            const imageUrl = String(p.image || "").trim();
            const hasImage = /^https:\/\//i.test(imageUrl);
            if (hasImage) {
              out.push(`${CTRL}MEDIA:${JSON.stringify({ mediaType: "image", url: interp(imageUrl, session.vars), caption: details })}`);
            }
            out.push(`\u2063MENU:${JSON.stringify({
              prompt: hasImage ? "Add this product to your cart?" : details,
              options: [`Add to Cart ${i + 1}`],
            })}`);
          }
          session.state = `mini_store|${cur.id}|select`;
          return;
        }

        case "cart": {
          const lines = Array.isArray(session.miniStoreCart) ? session.miniStoreCart : [];
          if (!lines.length) {
            out.push(sys("cart.emptyBrowse"));
            cur = next(cur.id, 0);
            break;
          }
          out.push(miniStoreCartText(c, lines, sys));
          out.push(`\u2063MENU:${JSON.stringify({ prompt: sys("cart.whatNext"), options: ["Checkout", "Remove item", "Keep shopping"] })}`);
          session.state = `mini_cart|${cur.id}|action`;
          return;
        }

        case "product_search":
          out.push(interp(c.question || "What product are you looking for?", session.vars));
          session.state = cur.id;
          return;

        case "csat":
          out.push(interp(c.question || "Rate your experience from 1 to 5.", session.vars));
          session.state = cur.id;
          return;

        case "business_hours": {
          const open = isOpenNow(c);
          out.push(interp(open ? c.openMessage : c.closedMessage, session.vars));
          cur = next(cur.id, open ? 0 : 1);
          break;
        }

        case "human_handoff":
          session.vars.handoff = "true";
          out.push(interp(c.message || "I am connecting you to a human teammate.", session.vars));
          cur = next(cur.id, 0);
          break;
        case "human_handoff_resolver": {
          if (dryRun) {
            out.push(interp(c.message || "Your query has been handed over to a human agent. Please wait.", session.vars));
            cur = next(cur.id, 0);
            break;
          }
          const countryCode = String(c.countryCode || "").replace(/[^+\d]/g, "");
          const phone = String(c.phone || "").replace(/\D/g, "");
          if (!String(c.resolverName || "").trim() || !countryCode || !phone) {
            out.push(sys("error.handoverNotConfigured"));
            return;
          }
          session.agentMode = true;
          session.vars.handoff = "true";
          out.push("\u0000HANDOFF:" + JSON.stringify({ resolverName: String(c.resolverName).trim(), resolverPhone: (countryCode.replace(/^\+/, "") + phone), message: interp(c.message || "Your query has been handed over to a human agent. Please wait.", session.vars) }));
          return;
        }

        case "tag_customer": {
          const tags = new Set(String(session.vars.tags || "").split(",").filter(Boolean));
          if (c.tag) tags.add(c.tag);
          session.vars.tags = Array.from(tags).join(",");
          // an explicitly empty message means "tag silently"
          out.push(interp(c.message ?? `Tagged as ${c.tag}.`, session.vars));
          cur = next(cur.id, 0);
          break;
        }

        case "global_variables": {
          const entries = Array.isArray(c.variables) ? c.variables : [];
          for (const entry of entries) {
            const name = String(entry?.name || "").trim();
            if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) continue;
            const raw = interp(String(entry.value ?? ""), session.vars);
            if (entry.type === "integer") {
              const value = raw.trim();
              if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) continue;
              session.vars[name] = Number(value);
            } else if (entry.type === "number") {
              const value = raw.trim();
              if (!value || !Number.isFinite(Number(value))) continue;
              session.vars[name] = Number(value);
            } else {
              session.vars[name] = raw;
            }
          }
          out.push(interp(c.message ?? "Variables saved.", session.vars));
          cur = next(cur.id, 0);
          break;
        }

        case "math_operations": {
          const leftText = interp(String(c.left ?? "0"), session.vars).trim();
          const rightText = interp(String(c.right ?? "0"), session.vars).trim();
          const left = Number(leftText);
          const right = Number(rightText);
          if (!leftText || !rightText || !Number.isFinite(left) || !Number.isFinite(right)) {
            out.push(sys("error.mathNeedsNumbers"));
            cur = next(cur.id, 0);
            break;
          }
          const operation = c.operation || "addition";
          const result = operation === "subtraction" ? left - right
            : operation === "multiplication" ? left * right
            : left + right;
          const field = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(c.saveAs || "")) ? c.saveAs : "result";
          session.vars[field] = Number.isFinite(result) ? Number(result.toPrecision(12)) : result;
          if (c.message !== "") out.push(interp(c.message ?? `Result: {${field}}`, session.vars));
          cur = next(cur.id, 0);
          break;
        }

        case "set_variable":
          session.vars[c.field || "value"] = interp(c.value || "", session.vars);
          out.push(interp(c.message ?? "Saved.", session.vars));
          cur = next(cur.id, 0);
          break;

        case "condition": {
          const actual = String(session.vars[c.field || "value"] ?? "").toLowerCase();
          const expected = String(c.value ?? "").toLowerCase();
          const match = c.operator === "contains" ? actual.includes(expected) : actual === expected;
          out.push(interp(match ? c.trueMessage : c.falseMessage, session.vars));
          cur = next(cur.id, match ? 0 : 1);
          break;
        }

        case "save_note":
          session.vars[c.field || "note"] = interp(c.note || "", session.vars);
          out.push(interp(c.message ?? "Note saved.", session.vars));
          cur = next(cur.id, 0);
          break;

        case "delay":
          // control marker — deliverReplies() pauses here; other surfaces strip it
          out.push(`${CTRL}DELAY:${Math.max(1, Math.min(30, parseInt(c.seconds, 10) || 3))}`);
          cur = next(cur.id, 0);
          break;

        case "shopify_trigger":
          if (session.vars?.shopifyEvent !== c.event) { session.state = null; return; }
          cur = next(cur.id, 0);
          break;

        case "shopify_action":
        case "shopify_list_products":
        case "shopify_search_products":
        case "shopify_get_product":
        case "shopify_get_inventory":
        case "shopify_create_product":
        case "shopify_update_product":
        case "shopify_list_orders":
        case "shopify_get_order":
        case "shopify_update_order":
        case "shopify_add_order_tags":
        case "shopify_create_draft_order": {
          let result;
          try {
            result = dryRun ? DRY_STUB : await hooks?.shopifyAction?.(c, session.vars);
            if (!result && !dryRun) throw new Error("Shopify action is not configured for this flow.");
          } catch (error) {
            result = { ok: false, error: error.message || "Shopify action failed." };
          }
          const field = c.saveAs || "shopifyResult";
          if (result && result.ok !== false) {
            session.vars[field] = result?.value ?? result;
            const simulatorProducts = hooks?.simulator && Array.isArray(result?.products);
            if (simulatorProducts) out.push("__FLOWBOT_SHOPIFY_PRODUCTS__:" + JSON.stringify(result.products));
            if (c.successMessage && !simulatorProducts) out.push(interp(c.successMessage, session.vars));
            cur = next(cur.id, 0);
          } else {
            session.vars[field + "_error"] = result?.error || "Shopify action failed.";
            out.push(interp(c.errorMessage || "Sorry, the Shopify request failed.", session.vars));
            cur = next(cur.id, 1);
          }
          break;
        }

        case "http_request": {
          const r = dryRun ? DRY_STUB : await httpRequest(c, session.vars);
          const field = c.saveAs || "apiResult";
          if (r.ok) {
            session.vars[field] = r.value;
            if (c.successMessage) out.push(interp(c.successMessage, session.vars));
            cur = next(cur.id, 0);
          } else {
            session.vars[field + "_error"] = r.error;
            out.push(interp(c.errorMessage ?? "Sorry, I couldn't reach the service right now. Please try again later.", session.vars));
            cur = next(cur.id, 1);
          }
          break;
        }

        case "send_email": {
          // Two modes:
          //  • smtp     → send directly via SMTP with the owner's app password
          //  • endpoint → POST {to, subject, body} to any email endpoint (Apps Script / API)
          // Branches on success/error like http_request.
          let r;
          if (dryRun) {
            r = DRY_STUB;
          } else if (c.mode === "smtp") {
            r = await sendEmailSmtp(c, session.vars);
          } else {
            const cfg = {
              method: "POST",
              url: c.url,
              headers: [{ key: "Content-Type", value: "application/json" }],
              body: JSON.stringify({ to: c.to || "", subject: c.subject || "", body: c.body || "" }),
            };
            r = await httpRequest(cfg, session.vars);
          }
          if (r.ok) {
            if (c.successMessage) out.push(interp(c.successMessage, session.vars));
            cur = next(cur.id, 0);
          } else {
            session.vars.email_error = r.error;
            if (c.errorMessage) out.push(interp(c.errorMessage, session.vars));
            cur = next(cur.id, 1);
          }
          break;
        }

        case "custom": {
          const waiting = await runCustomSteps(cur, session, out, 0, interp, optionPrompt, dryRun, hooks, sys);
          if (waiting) return;
          cur = next(cur.id, 0);
          break;
        }

        case "ai_reply":
          out.push(interp(c.greeting || "🤖 You're chatting with our AI assistant now. Ask me anything — type 0 to go back.", session.vars));
          session.state = cur.id;
          return;

        case "ai_employee":
          out.push(interp(c.greeting || "👋 Hi! I'm your support assistant. How can I help you today?", session.vars));
          session.state = cur.id;
          return;

        case "ai_shopping_assistant":
          session.aiShopHistory = session.aiShopHistory || {};
          session.aiShopHistory[cur.id] = [];
          session.aiShopMatches = [];
          out.push(interp(c.greeting || "🛍️ Hi! Tell me what you're shopping for, your budget, or the features you need. I'll find matching products from our catalog.", session.vars));
          session.state = `ai_shop|${cur.id}|chat`;
          return;

        case "ai_takeover":
          session.aiTakeoverNodeId = cur.id;
          session.aiTakeoverSteps = 0;
          session.aiTakeoverHistory = [];
          out.push(interp(c.greeting || "🤖 Hi! I'm your AI assistant. Tell me what you need and I'll guide you.", session.vars));
          session.state = `takeover|${cur.id}`;
          return;

        case "goodbye":
          out.push(interp(c.message, session.vars));
          // A Goodbye reached through the normal flow must also end autonomous takeover.
          delete session.aiTakeoverNodeId;
          delete session.aiTakeoverHistory;
          delete session.aiTakeoverSteps;
          session.state = null;
          // Goodbye wipes the conversation, but what the customer gave this turn must still reach
          // the data table. runBot reads and removes carryVars right after the turn (never persisted).
          session.carryVars = { ...session.vars };
          session.vars = {};
          session.aiHist = {};
          return;

        default:
          cur = next(cur.id, 0);
      }
    }
    if (!cur) session.state = null;
  }

  const t = String(text || "").trim();

  async function finishAiTakeover(fallbackReply) {
    const goodbyeNodes = flow.nodes.filter((node) => node.type === "goodbye");
    const goodbye = goodbyeNodes[goodbyeNodes.length - 1];
    // Clear takeover first so handleMessage cannot re-enter AI mode after Goodbye.
    delete session.aiTakeoverNodeId;
    delete session.aiTakeoverHistory;
    delete session.aiTakeoverSteps;
    session.state = null;
    if (goodbye) {
      await runFrom(goodbye);
    } else {
      out.push(String(fallbackReply || "Glad I could help!").slice(0, 1200));
    }
  }

  // Keep the model's tool list descriptive but secret-free. The engine, not the
  // model, executes every selected block and enforces its configured behaviour.
  // Compile the flow's business meaning and topology once per flow version.
  // Sessions are persisted between messages, so this blueprint is reused instead
  // of rebuilding the node/route description on every customer turn.
  const flowPlanSource = JSON.stringify({ nodes: flow.nodes, edges: flow.edges || [] });
  let flowPlanHash = 2166136261;
  for (let i = 0; i < flowPlanSource.length; i++) {
    flowPlanHash ^= flowPlanSource.charCodeAt(i);
    flowPlanHash = Math.imul(flowPlanHash, 16777619);
  }
  const flowPlanFingerprint = `${flowPlanSource.length}:${(flowPlanHash >>> 0).toString(36)}`;
  let takeoverPlan = session.aiTakeoverPlan;
  if (!takeoverPlan || takeoverPlan.version !== 1 || takeoverPlan.fingerprint !== flowPlanFingerprint) {
    const safeNodes = flow.nodes
      .filter(n => !["welcome", "shopify_trigger", "ai_takeover", "goodbye"].includes(n.type))
      .map(n => {
        const c = n.config || {};
        const purpose = c.description || c.label || c.message || c.question || c.prompt || c.title || c.successMessage ||
          ({
            appointment: "Collect appointment date and time",
            http_request: "Run the preconfigured HTTP/API integration",
            payment_gateway: "Create a payment request using the configured gateway",
            send_email: "Send the configured business email",
            human_handoff: "Escalate the conversation to a human agent",
            shopify_action: "Run the configured Shopify action",
          }[n.type] || `Execute the configured ${n.type} block`);
        const isMenu = menuTypes.has(n.type);
        const isCollector = Boolean(collectConfig[n.type]) || n.type === "csat" ||
          (n.type === "custom" && Array.isArray(c.steps) && c.steps.some((step) => step?.kind === "ask"));
        const faqPairs = n.type === "faq" && Array.isArray(c.pairs)
          ? c.pairs.slice(0, 40).map((pair) => ({
              question: String(pair?.k || "").slice(0, 160),
              answer: String(pair?.a || "").slice(0, 600),
            })).filter((pair) => pair.question && pair.answer)
          : undefined;
        const customQuestions = n.type === "custom" && Array.isArray(c.steps)
          ? c.steps.filter((step) => step?.kind === "ask").slice(0, 20).map((step) => ({
              field: String(step.field || "value").slice(0, 80),
              question: String(step.question || "Please share the details").slice(0, 180),
              required: step.required !== false && step.optional !== true,
            }))
          : undefined;
        // Extract customer-safe business knowledge from every configured block.
        // Never send credentials, API headers/bodies, raw URLs, or secret fields to the model.
        const knowledgeKeys = new Set([
          "message", "prompt", "question", "caption", "title", "description", "context",
          "note", "openMessage", "closedMessage", "trueMessage", "falseMessage",
          "successMessage", "errorMessage", "greeting", "address", "phone", "email",
          "website", "mapsUrl", "price", "priceShown", "priceUsed", "currency",
          "name", "specifications", "details", "policy", "terms", "hours", "timings",
          "services", "features", "category", "k", "a", "value", "options", "items",
          "products", "pairs", "variables", "steps", "event", "tag", "field"
        ]);
        const extractKnowledge = (value, key = "", depth = 0) => {
          if (depth > 4 || value == null) return [];
          if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
            if (!knowledgeKeys.has(key) || /token|secret|password|api.?key|authorization|credential|header|body|^url$/i.test(key)) return [];
            const text = String(value).trim();
            return text ? [text.slice(0, 500)] : [];
          }
          if (Array.isArray(value)) return value.slice(0, 40).flatMap((item) => extractKnowledge(item, key, depth + 1));
          if (typeof value !== "object") return [];
          return Object.entries(value).flatMap(([childKey, child]) => {
            if (/token|secret|password|api.?key|authorization|credential|header|body|^url$/i.test(childKey)) return [];
            return extractKnowledge(child, childKey, depth + 1);
          });
        };
        const businessKnowledge = [...new Set(extractKnowledge(c))].slice(0, 80);
        const actionTypes = new Set([
          "appointment", "http_request", "send_email", "payment_gateway", "shopify_action",
          "shopify_list_products", "shopify_search_products", "shopify_get_product",
          "shopify_get_inventory", "shopify_create_product", "shopify_update_product",
          "shopify_list_orders", "shopify_get_order", "shopify_update_order",
          "shopify_add_order_tags", "shopify_create_draft_order", "human_handoff_resolver",
          "order_billing", "store_catalog", "cart", "custom", "math_operations",
          "set_variable", "tag_customer", "save_note"
        ]);
        return {
          id: n.id,
          type: n.type,
          label: c.label || n.type,
          purpose: String(purpose).slice(0, 240),
          collects: String(collectConfig[n.type] ? fieldName(n) : (c.field || "")).slice(0, 80),
          ...(businessKnowledge.length ? { businessKnowledge } : {}),
          ...(actionTypes.has(n.type) ? { executable: true } : {}),
          ...(isCollector ? {
            question: String(c.question || collectConfig[n.type]?.question || purpose).slice(0, 180),
            required: c.required !== false && c.optional !== true,
          } : {}),
          ...(isMenu ? { options: (Array.isArray(c.options) ? c.options : []).slice(0, 30).map((option) => String(option).slice(0, 120)) } : {}),
          ...(faqPairs?.length ? { faqPairs } : {}),
          ...(customQuestions?.length ? { customQuestions } : {}),
        };
      });
    const nodeLabels = Object.fromEntries(flow.nodes.map((node) => [
      node.id,
      String(node.config?.label || node.type).slice(0, 60),
    ]));
    const nodeTypes = Object.fromEntries(flow.nodes.map((node) => [node.id, node.type]));
    const routeMap = (Array.isArray(flow.edges) ? flow.edges : []).slice(0, 80).map((edge) => ({
      from: edge.from,
      fromType: nodeTypes[edge.from] || "unknown",
      fromLabel: nodeLabels[edge.from] || "",
      port: Number.isFinite(Number(edge.fromPort)) ? Number(edge.fromPort) : 0,
      to: edge.to,
      toType: nodeTypes[edge.to] || "unknown",
      toLabel: nodeLabels[edge.to] || "",
    }));
    takeoverPlan = { version: 1, fingerprint: flowPlanFingerprint, safeNodes, routeMap };
    session.aiTakeoverPlan = takeoverPlan;
  }
  const takeoverSafeVars = Object.fromEntries(
    Object.entries(session.vars || {})
      .filter(([key, value]) => value != null && !/token|secret|password|api.?key|authorization/i.test(key))
      .map(([key, value]) => [key, String(value).slice(0, 500)])
  );
  const takeoverSystemContext = (tc, currentNode) => [
    tc.context || "You are a capable, reliable employee of this business working on its WhatsApp customer desk.",
    "EMPLOYEE MINDSET: Own the customer's request from first message to a clear outcome. Be warm, professional, proactive and accountable. Do not behave like a generic FAQ bot or make the customer manage your workflow.",
    "Understand the real goal behind the customer's words. Inspect the configured flow routes and identify the relevant business action before starting to collect details.",
    "AI-LED CONVERSATION RULE: After AI Takeover starts, YOU handle the customer conversation. Ask required questions yourself in natural language, one at a time. Do not navigate to menu, quick-reply, interactive-list, language, collect, or custom question blocks just to ask questions. An appointment block may be selected only after its appointmentTime value has been collected; the engine will reuse that value and continue its connected route. Never show a configured menu unless the customer explicitly asks to see options.",
    "Collect required booking details conversationally and remember every answer from chat history. For a repair booking, ask only for fields actually required by the configured route (for example device/model, issue, address and preferred time); do not assume these are all required. Do not repeat questions already answered.",
    "When you have enough information, return the collected values in the vars object using the exact field names exposed by the configured blocks, then navigate directly to the relevant configured booking/API/action block. Prefer an action block over a question/collector block. Never claim a booking succeeded until the engine confirms the configured action ran successfully.",
    "Do not navigate to menu, quick_reply, clickable_menu, interactive_list, language or collector blocks just to ask questions. Custom blocks that contain action steps (such as api, set or choice) may be selected when they are the configured next business action; do not select a custom block whose only purpose is asking a question. Appointment blocks may be selected after appointmentTime is collected.",
    "BUSINESS MANUAL RULE: Treat every supplied paragraph, block description, product detail, policy, price, service, timing, contact detail and FAQ as one business manual. Understand the meaning and relationships between these facts, answer any customer question that can be answered from them, and carry out the processes they define. The customer may describe a goal in completely different words from the manual; infer the intended process without inventing missing facts.",
    "PROCESS AUTONOMY: You own appointments, enquiries, support, order assistance, product discovery, lead qualification, cancellations, rescheduling, payments and other processes only when the business knowledge and configured executable integrations support them. Collect required details naturally, one at a time; ask for explicit confirmation before consequential actions; then select the configured action/tool and verify its real result.",
    "KNOWLEDGE BOUNDARY: Use all available businessKnowledge and FAQ details as factual source material. If a fact or process is absent, do not fabricate availability, prices, policies, booking status or capabilities. Ask a clarifying question or offer human handoff.",
    "FAQ RULE: Answer business FAQs directly from the supplied FAQ question/answer pairs and business context. This includes opening hours, timings, address, location, fees, services, policies and contact details when configured. Match the customer's question to the closest FAQ and answer naturally without entering a booking flow or making them type 0. If the answer is not present, say you do not have that detail and offer human help; never guess.",
    "CONTROL RULE: You own the conversation and decide whether the customer is asking a question, selecting an option, or requesting an action. Keep the current task and collected details in context. Answer side questions (such as clinic timings or address) directly, then resume the pending task only when appropriate; never lose or restart the booking journey.",
    "If the flow path contains a menu, the customer's selection belongs to that menu. Do not ask them to repeat the selection or treat it as a new intent.",
    "Understand the real goal behind the customer's words. Ask focused questions, one at a time where practical, and collect only the details needed to complete the task.",
    "Act like a trained sales and operations employee: answer product/service questions using configured business knowledge, help customers compare suitable options, explain policies, qualify genuine leads, handle support requests and guide customers through the next practical step.",
    "Keep track of what the customer has already told you. Never ask again for information already present in conversation history or safe conversation variables. If information conflicts, politely confirm the correct value.",
    "Own the task until it is completed, blocked by missing information/permissions, or needs a human. Do not say 'done', 'booked', 'cancelled', 'paid' or 'updated' until the corresponding configured action actually succeeds.",
    "If a configured action fails, explain the issue plainly, make a safe retry only when appropriate, or escalate to a human. Never silently abandon the customer or pretend a failed action succeeded.",
    "Follow the business instructions, pricing, policies, tone and service boundaries supplied in the business context. If the answer is not in the available knowledge, say so and offer human help rather than guessing.",
    "Adapt to the customer's language and level of formality. Keep replies natural, concise and customer-facing; never mention AI prompts, routing, blocks or internal workflow.",
    "Before ending, ensure the customer's original request has an outcome. Briefly recap important confirmed details when useful, then finish through the configured Goodbye block.",
    "You are responsible for completing the customer's request, not merely suggesting which block they should use.",
    "Treat the configured flow blocks as your available tools. Choose a block by its exact ID; never invent IDs or claim a tool ran before the engine executes it.",
    "For appointments, collect required details conversationally and save them under the exact configured variable names. Once appointmentTime is available, navigate to the connected appointment block so its question is skipped and its confirmation/API route runs. For orders, products, FAQs, support and other tasks, use the relevant configured blocks and integrations.",
    "Use configured HTTP/API, email, Shopify, payment and handoff blocks when they are clearly relevant and present in this flow. These are real business actions: only trigger them when the customer has clearly requested the action; for payments, orders, cancellations or other consequential changes, obtain explicit customer confirmation first. Never invent amounts, order IDs, availability, credentials or results.",
    "Do not expose internal block IDs, API URLs, headers, credentials or implementation details to the customer.",
    'Return ONLY valid JSON in this shape: {"action":"navigate|reply|finish","nodeId":"optional block id","reply":"optional customer text","vars":{"fieldName":"collected value"}}. Include vars whenever the customer has supplied new details; use exact configured field names and never invent values.',
    "Use navigate when you need a configured block to perform the next step. Use reply only for a short clarification or progress update without changing the waiting block. Use finish only after the request is complete, the customer asks to end, or no further bot action is needed; finish sends the conversation to the flow's Goodbye block.",
    `Current waiting block: ${currentNode ? JSON.stringify({ id: currentNode.id, type: currentNode.type, label: currentNode.config?.label || currentNode.type }) : "none"}.`,
    `Available configured blocks: ${JSON.stringify(takeoverPlan.safeNodes)}`,
    `Connected flow routes (from -> to; port 0 is the default/success path): ${JSON.stringify(takeoverPlan.routeMap)}`,
    `Conversation variables: ${JSON.stringify(takeoverSafeVars)}`,
    `PRIORITY BUSINESS FACTS (always use these before saying information is unavailable): ${JSON.stringify(takeoverPlan.safeNodes.filter((node) => Array.isArray(node.businessKnowledge) && node.businessKnowledge.length).sort((a, b) => Number(a.type === "location") - Number(b.type === "location") || Number(a.type === "faq") - Number(b.type === "faq")).map((node) => ({ block: node.label, type: node.type, facts: node.businessKnowledge }))) }`,
    "Be proactive: ask only for required information from the selected route, display configured options as lists, answer FAQs directly from the configured knowledge, execute the flow's actions, verify their actual result from the engine's response, then finish."
  ].join("\n");

  // AI Takeover owns routing while active. The deterministic engine executes
  // the selected configured blocks; the AI only chooses the next step.
  if (session.state && String(session.state).startsWith("takeover|")) {
    const takeoverId = String(session.state).slice("takeover|".length);
    const takeover = byId[takeoverId];
    if (!takeover || takeover.type !== "ai_takeover") {
      session.state = null; delete session.aiTakeoverNodeId;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    session.aiTakeoverNodeId = takeoverId;
    // Keep the takeover marker intact while the model is running. If the provider times
    // out or returns an error, the next customer message must resume this same
    // controller instead of falling through to the Welcome block.
    const c = takeover.config || {};
    const history = (session.aiTakeoverHistory ||= []);
    if (t === "0" || /^(exit takeover|stop takeover)$/i.test(t)) {
      await finishAiTakeover("AI assistance ended.");
      return out;
    }
    if ((session.aiTakeoverSteps || 0) >= 20) {
      out.push(interp(c.limitMessage || "I have reached the conversation step limit. A team member can help you continue.", session.vars));
      await finishAiTakeover();
      return out;
    }

    // Deterministically resolve an explicit selection from a menu directly
    // connected to this Takeover before asking the model to interpret it.
    // This prevents a malformed/incorrect model nodeId from breaking common
    // intents such as "Book repairing" -> "Book a repair".
    const normalizeIntent = (value) => String(value || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\b(a|an|the|for|to|can|could|would|you|me|i|want|need|please|help|with)\b/g, " ")
      .replace(/\bing\b/g, "")
      .replace(/\\s+/g, " ").trim();
    const editDistance = (left, right) => {
      const row = Array.from({ length: right.length + 1 }, (_, index) => index);
      for (let i = 1; i <= left.length; i++) {
        let diagonal = row[0];
        row[0] = i;
        for (let j = 1; j <= right.length; j++) {
          const above = row[j];
          row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
          diagonal = above;
        }
      }
      return row[right.length];
    };
    const findMenuOptionIndex = (options, input) => {
      const incoming = normalizeIntent(input).split(" ").filter(Boolean);
      if (!incoming.length) return -1;
      const exact = options.findIndex((option) => normalizeIntent(option) === normalizeIntent(input));
      if (exact >= 0) return exact;
      const scores = options.map((option, index) => {
        const words = normalizeIntent(option).split(" ").filter(Boolean);
        if (!words.length) return { index, score: 0 };
        const matched = words.filter((word) => incoming.some((candidate) => {
          if (candidate === word || candidate.startsWith(word) || word.startsWith(candidate)) return true;
          return editDistance(candidate, word) <= (Math.max(candidate.length, word.length) >= 8 ? 2 : 1);
        })).length;
        return { index, score: matched / words.length };
      }).filter((entry) => entry.score >= 0.75).sort((x, y) => y.score - x.score);
      return scores.length && (scores.length === 1 || scores[0].score > scores[1].score) ? scores[0].index : -1;
    };
    const incomingIntent = normalizeIntent(t);
    const entryMenu = next(takeoverId, 0);
    if (entryMenu && menuTypes.has(entryMenu.type) && incomingIntent.length >= 3) {
      const menuOptions = Array.isArray(entryMenu.config?.options) ? entryMenu.config.options : [];
      const selectedIndex = findMenuOptionIndex(menuOptions, t);
      if (selectedIndex >= 0) {
        const selectedOption = String(menuOptions[selectedIndex]);
        session.vars[`${entryMenu.type}_choice`] = selectedOption;
        session.vars.choice = selectedOption;
        if (entryMenu.type === "language") session.vars.language = selectedOption;
        const destination = next(entryMenu.id, selectedIndex);
        if (destination) {
          session.aiTakeoverSteps = (session.aiTakeoverSteps || 0) + 1;
          session.state = null;
          await runFrom(destination);
          if (!session.state && session.aiTakeoverNodeId) session.state = `takeover|${takeoverId}`;
          return out;
        }
      }
    }

    const promptConfig = { ...c, context: takeoverSystemContext(c, null) };
    if (dryRun) { out.push("[dry-run: AI Takeover routing skipped]"); return out; }
    const route = await aiReply(promptConfig, history, t, session.vars, hooks?.consumeAiQuota, hooks?.premiumAiProvider || "sarvam");
    if (!route.ok) {
      logAiDiagnostic("AI_TAKEOVER_REPLY_FAILED", { errorCode: route.errorCode || "UNKNOWN_AI_ERROR" });
      // In the pre-production simulator, expose the provider failure so it can be debugged.
      // Live customer conversations keep the configured, customer-safe fallback.
      out.push(hooks?.simulator
        ? `⚠️ AI provider error (${route.errorCode || "UNKNOWN_AI_ERROR"}): ${String(route.error || "No response returned.").slice(0, 240)}`
        : interp(c.errorMessage || "I'm having trouble guiding this conversation right now.", session.vars));
      return out;
    }
    history.push({role:"user",content:t},{role:"assistant",content:route.text});
    // A plain AI reply ends this turn but not the takeover. Keep the session
    // pointed at the takeover controller so the next customer message is routed
    // with the same history instead of restarting the flow at its Welcome block.
    session.state = `takeover|${takeoverId}`;
    let decision;
    const routeText = String(route.text || "").trim();
    const unfenced = routeText.replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/i, "").trim();
    try {
      decision = JSON.parse(unfenced);
    } catch {
      const jsonCandidate = unfenced.match(/\{[\s\S]*\}/)?.[0];
      if (jsonCandidate) {
        try { decision = JSON.parse(jsonCandidate); } catch { /* preserve plain text below */ }
      }
      if (!decision) {
        // Do not discard a useful conversational response if the model misses JSON format.
        const plainReply = unfenced.replace(/^["']|["']$/g, "").trim();
        out.push(plainReply.slice(0, 1200) || "Could you tell me a little more about what you'd like to do?");
        return out;
      }
    }
    // If the customer selected a configured menu option in natural language,
    // persist the same aliases that the deterministic menu handler would set.
    for (const menu of flow.nodes.filter((node) => menuTypes.has(node.type))) {
      const options = Array.isArray(menu.config?.options) ? menu.config.options : [];
      const lower = t.toLowerCase();
      const optionIndex = options.findIndex((option) => String(option).trim().toLowerCase() === lower);
      if (optionIndex >= 0 && optionIndex < options.length) {
        const selected = String(options[optionIndex]);
        session.vars[menu.type + "_choice"] = selected;
        session.vars.choice = selected;
        if (menu.type === "language") session.vars.language = selected;
        break;
      }
    }
    // Persist only safe, simple values supplied by the model from the conversation.
    // This lets AI Takeover collect details naturally without showing deterministic question blocks.
    if (decision.vars && typeof decision.vars === "object" && !Array.isArray(decision.vars)) {
      const allowedFields = new Set();
      for (const node of flow.nodes) {
        const cfg = node.config || {};
        if (collectConfig[node.type]) allowedFields.add(fieldName(node));
        if (cfg.field) allowedFields.add(String(cfg.field));
        if (node.type === "custom" && Array.isArray(cfg.steps)) {
          for (const step of cfg.steps) if (step?.kind === "ask" && step.field) allowedFields.add(String(step.field));
        }
        if (node.type === "global_variables" && Array.isArray(cfg.variables)) {
          for (const entry of cfg.variables) if (entry?.name) allowedFields.add(String(entry.name));
        }
      }
      for (const [key, value] of Object.entries(decision.vars).slice(0, 20)) {
        if (!allowedFields.has(key) || /token|secret|password|api.?key|authorization/i.test(key)) continue;
        if (["string", "number", "boolean"].includes(typeof value)) {
          session.vars[key] = String(value).slice(0, 500);
        }
      }
    }
    if (decision.action === "finish" || decision.action === "exit") {
      await finishAiTakeover(decision.reply);
      return out;
    }
    if (decision.action === "reply") { out.push(String(decision.reply || "Could you tell me more?").slice(0,1200)); return out; }
    if (decision.action !== "navigate") {
      out.push(sys("ai.tellMeMore"));
      return out;
    }
    const target = byId[String(decision.nodeId || "")];
    const forbiddenTypes = new Set(["welcome", "shopify_trigger", "ai_takeover", "goodbye"]);
    if (!target || target.id === takeoverId || forbiddenTypes.has(target.type)) {
      session.state = `takeover|${takeoverId}`;
      out.push(sys("ai.noMatchingStep"));
      return out;
    }

    // A model may occasionally select a question/menu block despite the AI-led
    // instructions. Keep takeover in control and turn that block into a prompt,
    // rather than rejecting the route or dropping into deterministic mode.
    if (menuTypes.has(target.type)) {
      const options = Array.isArray(target.config?.options) ? target.config.options : [];
      const optionIndex = findMenuOptionIndex(options, t);
      if (optionIndex >= 0) {
        const selected = String(options[optionIndex]);
        session.vars[`${target.type}_choice`] = selected;
        session.vars.choice = selected;
        if (target.type === "language") session.vars.language = selected;
        const destination = next(target.id, optionIndex);
        if (destination) {
          session.aiTakeoverSteps = (session.aiTakeoverSteps || 0) + 1;
          session.state = null;
          await runFrom(destination);
          if (!session.state && session.aiTakeoverNodeId) session.state = `takeover|${takeoverId}`;
          return out;
        }
      }
      // Let the deterministic menu handler consume the customer's next selection.
      session.state = target.id;
      out.push(optionPrompt(target.config || {}, session.vars));
      return out;
    }

    if (collectConfig[target.type]) {
      const field = fieldName(target);
      const existing = session.vars[field];
      if (existing != null && String(existing).trim() !== "") {
        session.aiTakeoverSteps = (session.aiTakeoverSteps || 0) + 1;
        session.state = null;
        await runFrom(target);
        if (!session.state && session.aiTakeoverNodeId) session.state = `takeover|${takeoverId}`;
      } else {
        // Hand the next customer message to the selected collector directly.
        // handleMessage restores the takeover controller after the block completes.
        session.state = target.id;
        out.push(interp(target.config?.question || collectConfig[target.type].question || "Please share the details:", session.vars));
      }
      return out;
    }

    session.aiTakeoverSteps = (session.aiTakeoverSteps || 0) + 1;
    session.state = null; await runFrom(target);
    if (!session.state && session.aiTakeoverNodeId) session.state = `takeover|${takeoverId}`;
    return out;
  }

  if (!session.state) {
    const event = session.vars?.shopifyEvent;
    const start = event
      ? flow.nodes.find((n) => n.type === "shopify_trigger" && n.config?.event === event && (!session.vars?.shopifyTriggerNodeId || n.id === session.vars.shopifyTriggerNodeId))
      : flow.nodes.find((n) => n.type === "welcome");
    if (!start) {
      if (!event) out.push(sys("error.noWelcomeBlock"));
      return out;
    }
    await runFrom(start);
    return out;
  }

  // AI Shopping Assistant searches only the Store Catalog blocks configured in this flow.
  if (session.state && session.state.startsWith("ai_shop|")) {
    const [, nodeId, stage] = session.state.split("|");
    const node = byId[nodeId];
    if (!node || node.type !== "ai_shopping_assistant") {
      session.state = null;
      delete session.aiShopMatches;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    const c = node.config || {};
    const catalogProducts = flow.nodes
      .filter((item) => item.type === "store_catalog")
      .flatMap((catalogNode) => (Array.isArray(catalogNode.config?.products) ? catalogNode.config.products : [])
        .map((product, index) => ({
          nodeId: catalogNode.id,
          index,
          name: interp(product?.name || "Product", session.vars),
          price: Number(product?.price),
          currency: catalogNode.config?.currency || "₹",
          specifications: interp(product?.specifications || "", session.vars),
          description: interp(product?.description || "", session.vars),
          image: interp(product?.image || "", session.vars),
        })))
      .filter((product) => product.name && Number.isFinite(product.price) && product.price >= 0);

    if (stage === "chat") {
      if (/^(0|exit|stop|done|back|finish shopping)$/i.test(t)) {
        delete session.aiShopMatches;
        delete session.aiShopHistory;
        const cartNode = flow.nodes.find((item) => item.type === "cart");
        session.state = null;
        if (cartNode && (session.miniStoreCart || []).length) {
          await runFrom(cartNode);
          return out;
        }
        return out.length ? out : ["Shopping assistant closed."];
      }
      if (!catalogProducts.length) {
        out.push(sys("error.noCatalogProducts"));
        return out;
      }
      if (dryRun) {
        out.push("[dry-run: AI Shopping Assistant skipped]");
        return out;
      }
      const productContext = catalogProducts.map((product, index) => ({
        index, name: product.name, price: product.price, currency: product.currency,
        specifications: product.specifications, description: product.description,
      }));
      const systemContext = [
        c.context || "You are a helpful shopping assistant for this business.",
        "Recommend products only from the supplied Store Catalog. Never invent products, prices, specifications, stock or discounts.",
        "Match the customer's budget, product type and requirements. If you need more information, ask one short question and return an empty productIndexes array.",
        "Return ONLY valid JSON with this exact shape: {\"reply\":\"customer-facing answer\",\"productIndexes\":[0,1]}. Use zero-based indexes from the catalog list. Return every relevant matching product index; do not impose an arbitrary result limit. Do not include markdown.",
        "Available products: " + JSON.stringify(productContext),
        "Current cart: " + JSON.stringify((session.miniStoreCart || []).map((line) => ({ name: line.name, price: line.price, quantity: line.quantity }))),
      ].join("\n");
      const history = ((session.aiShopHistory ||= {})[nodeId] ||= []);
      const result = await aiReply({ context: systemContext }, history, t, session.vars, hooks?.consumeAiQuota, hooks?.premiumAiProvider || "sarvam");
      if (!result.ok) {
        out.push(result.error || "I'm having trouble finding products right now. Please try again.");
        return out;
      }
      history.push({ role: "user", content: t }, { role: "assistant", content: result.text });
      if (history.length > 12) history.splice(0, history.length - 12);
      let decision;
      try {
        const raw = result.text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
        const json = raw.match(/\{[\s\S]*\}/);
        decision = JSON.parse(json ? json[0] : raw);
      } catch {
        out.push(sys("shop.askTypeOrBudget"));
        return out;
      }
      const indexes = Array.isArray(decision.productIndexes) ? decision.productIndexes : [];
      const matches = [...new Set(indexes.map(Number))]
        .filter((index) => Number.isInteger(index) && index >= 0 && index < catalogProducts.length);
      out.push(String(decision.reply || "Here are a few options that may work for you.").slice(0, 1000));
      if (!matches.length) return out;
      session.aiShopMatches = matches.map((index) => catalogProducts[index]);
      // Render each recommendation as a complete, ordered product card:
      // image first, then its details/specifications, then its own Add to Cart action.
      session.aiShopMatches.forEach((product, index) => {
        const details = [
          `🛍️ ${product.name}`,
          `Price: ${product.currency}${product.price}`,
          product.description,
          product.specifications ? `Specifications: ${product.specifications}` : "",
        ].filter(Boolean).join("\n");
        if (/^https:\/\//i.test(String(product.image || ""))) {
          out.push(`\u0000MEDIA:${JSON.stringify({
            mediaType: "image",
            url: product.image,
            caption: details,
          })}`);
        } else {
          out.push(details);
        }
        out.push(`\u2063MENU:${JSON.stringify({
          prompt: "Would you like to add this product to your cart?",
          options: [`Add ${index + 1} to Cart`],
        })}`);
      });
      session.state = `ai_shop|${nodeId}|select`;
      return out;
    }

    if (stage === "select") {
      const match = /^(?:add\s*(\d+)(?:\s*to\s*cart)?|(\d+))$/i.exec(t);
      const index = match ? Number(match[1] || match[2]) - 1 : -1;
      const product = (session.aiShopMatches || [])[index];
      if (!product) {
        out.push(sys("menu.pickRecommended"));
        return out;
      }
      session.aiShopPending = product;
      session.state = `ai_shop|${nodeId}|quantity`;
      out.push(`How many ${product.name} would you like? Reply with a quantity (1-999).`);
      return out;
    }

    if (stage === "quantity") {
      if (!/^\d+$/.test(t) || Number(t) < 1 || Number(t) > 999) {
        out.push(sys("cart.quantityOneTo999"));
        return out;
      }
      const product = session.aiShopPending;
      if (!product) {
        session.state = `ai_shop|${nodeId}|chat`;
        out.push(sys("shop.askWhatProduct"));
        return out;
      }
      const key = `${product.nodeId}:${product.index}`;
      const cart = (session.miniStoreCart ??= []);
      const existing = cart.find((line) => line.key === key);
      if (existing) existing.quantity += Number(t);
      else cart.push({
        key, name: product.name, price: product.price, quantity: Number(t),
        currency: product.currency, specifications: product.specifications,
        description: product.description, image: product.image,
      });
      delete session.aiShopPending;
      out.push(`✅ Added ${t} × ${product.name} to your cart.`);
      out.push(`\u2063MENU:${JSON.stringify({ prompt: "What would you like to do next?", options: ["Find more products", "View cart", "Finish shopping"] })}`);
      session.state = `ai_shop|${nodeId}|after_add`;
      return out;
    }

    if (stage === "after_add") {
      if (/^(find more products|find more|more|1)$/i.test(t)) {
        session.state = `ai_shop|${nodeId}|chat`;
        out.push(sys("shop.anythingElse"));
        return out;
      }
      if (/^(view cart|cart|2)$/i.test(t)) {
        const cartNode = flow.nodes.find((item) => item.type === "cart");
        if (!cartNode) {
          out.push(sys("cart.noCartBlockItem"));
          session.state = `ai_shop|${nodeId}|chat`;
          return out;
        }
        session.state = null;
        await runFrom(cartNode);
        return out;
      }
      if (/^(continue|finish shopping|done|3)$/i.test(t)) {
        delete session.aiShopMatches;
        delete session.aiShopHistory;
        const cartNode = flow.nodes.find((item) => item.type === "cart");
        session.state = null;
        if (!cartNode) {
          out.push(sys("cart.noCartBlockItems"));
          return out;
        }
        await runFrom(cartNode);
        return out;
      }
      out.push(sys("store.chooseFindCartFinish"));
      return out;
    }
  }

  // Mini Store state is shared by all Store Catalog blocks in this customer session.
  if (session.state && session.state.startsWith("mini_store|")) {
    const [, nodeId, stage] = session.state.split("|");
    const node = byId[nodeId];
    if (!node || node.type !== "store_catalog") {
      session.state = null;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    const c = node.config || {};
    const products = (Array.isArray(c.products) ? c.products : []).slice(0, 3);
    if (stage === "select") {
      const match = /^(?:add(?:\s+to\s+cart)?\s*)?(\d+)$/i.exec(t);
      const index = match ? Number(match[1]) - 1 : -1;
      if (index < 0 || index >= products.length) {
        out.push(`Please choose Add to Cart 1-${products.length}.`);
        return out;
      }
      session.miniStorePending = { nodeId, index };
      session.state = `mini_store|${nodeId}|quantity`;
      out.push(`How many ${interp(products[index].name || "items", session.vars)} would you like? Reply with a quantity (1-999).`);
      return out;
    }
    if (stage === "quantity") {
      if (!/^\d+$/.test(t) || Number(t) < 1 || Number(t) > 999) {
        out.push(sys("cart.quantityOneTo999"));
        return out;
      }
      const pending = session.miniStorePending || {};
      const product = products[pending.index];
      if (!product) {
        session.state = null;
        delete session.miniStorePending;
        return handleMessage(flow, text, session, trace, dryRun, hooks);
      }
      const price = Number(product.price);
      if (!Number.isFinite(price) || price < 0) {
        out.push(sys("error.invalidPrice"));
        return out;
      }
      const quantity = Number(t);
      const key = `${nodeId}:${pending.index}`;
      const cart = (session.miniStoreCart ??= []);
      const existing = cart.find((line) => line.key === key);
      if (existing) existing.quantity += quantity;
      else cart.push({
        key, name: interp(product.name || "Product", session.vars),
        price, quantity, currency: c.currency || "₹",
        specifications: interp(product.specifications || "", session.vars),
        description: interp(product.description || "", session.vars),
        image: interp(product.image || "", session.vars),
      });
      delete session.miniStorePending;
      out.push(`✅ Added ${quantity} × ${interp(product.name || "Product", session.vars)} to your cart.`);
      out.push(`\u2063MENU:${JSON.stringify({ prompt: "What would you like to do next?", options: ["Add more from this section", "Continue"] })}`);
      session.state = `mini_store|${nodeId}|after_add`;
      return out;
    }
    if (stage === "after_add") {
      if (/^(add more from this section|add more|same section|1)$/i.test(t)) {
        session.state = `mini_store|${nodeId}|select`;
        out.push(sys("store.chooseAnotherProduct"));
        return out;
      }
      if (/^(continue|2)$/i.test(t)) {
        session.state = null;
        await continueOrEnd(node, 0);
        return out;
      }
      out.push(sys("store.chooseAddMoreOrContinue"));
      return out;
    }
  }

  if (session.state && session.state.startsWith("mini_cart|")) {
    const [, nodeId, stage] = session.state.split("|");
    const node = byId[nodeId];
    if (!node || node.type !== "cart") {
      session.state = null;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    const c = node.config || {};
    const cart = (session.miniStoreCart ??= []);
    const showCart = () => miniStoreCartText(c, cart, sys);
    if (stage === "action") {
      const answer = t.toLowerCase();
      if (/^(checkout|1)$/i.test(answer)) {
        if (!cart.length) {
          out.push(sys("cart.empty"));
          session.state = null;
          return out;
        }
        const total = Math.round(cart.reduce((sum, line) => sum + line.price * line.quantity, 0) * 100) / 100;
        const billLines = cart.map((line, i) => `${i + 1}. ${line.name} × ${line.quantity} — ${line.currency}${(line.price * line.quantity).toFixed(2)}`);
        const bill = [interp(c.title || "🧾 Order summary", session.vars), ...billLines, "", `Total: ${c.currency || cart[0]?.currency || "₹"}${total.toFixed(2)}`, "", interp(c.checkoutMessage || "Thank you! Your order has been recorded.", session.vars)].join("\n");
        session.vars.total = total;
        session.vars.items_count = cart.length;
        session.vars.item_list = billLines.join("\n");
        session.vars.bill = bill;
        session.miniStoreCart = [];
        session.state = null;
        out.push(bill);
        await continueOrEnd(node, 0);
        return out;
      }
      if (/^(remove item|remove|2)$/i.test(answer)) {
        if (!cart.length) { out.push(sys("cart.empty")); session.state = null; return out; }
        out.push(`Reply with the item number to update its quantity (use 0 to remove it):\n${cart.map((line, i) => `${i + 1}. ${line.name} × ${line.quantity}`).join("\n")}`);
        session.state = `mini_cart|${nodeId}|update`;
        return out;
      }
      if (/^(keep shopping|continue|3)$/i.test(answer)) {
        const lastMenu = byId[session.miniStoreLastMenu];
        const last = byId[session.miniStoreLastCatalog];
        if (lastMenu && menuTypes.has(lastMenu.type)) {
          session.state = null;
          await runFrom(lastMenu);
        } else if (last?.type === "store_catalog") {
          session.state = null;
          await runFrom(last);
        } else {
          out.push(sys("store.chooseCategory"));
          session.state = null;
        }
        return out;
      }
      out.push(`Please choose Checkout, Remove item or Keep shopping.\n\n${showCart()}`);
      return out;
    }
    if (stage === "update") {
      const match = /^(\d+)\s*(?:[.)]\s*)?(\d+)?$/.exec(t);
      if (!match) {
        out.push(sys("cart.updateHowTo"));
        return out;
      }
      const index = Number(match[1]) - 1;
      if (index < 0 || index >= cart.length) {
        out.push(`Choose an item number from 1 to ${cart.length}.`);
        return out;
      }
      if (match[2] === undefined) {
        session.miniStoreUpdateIndex = index;
        session.state = `mini_cart|${nodeId}|quantity`;
        out.push(`New quantity for ${cart[index].name}? Reply 0 to remove it.`);
        return out;
      }
      const quantity = Number(match[2]);
      if (quantity === 0) cart.splice(index, 1);
      else if (quantity <= 999) cart[index].quantity = quantity;
      else { out.push(sys("cart.quantityBetween")); return out; }
      out.push(showCart());
      out.push(`\u2063MENU:${JSON.stringify({ prompt: sys("cart.whatNext"), options: ["Checkout", "Remove item", "Keep shopping"] })}`);
      session.state = `mini_cart|${nodeId}|action`;
      return out;
    }
    if (stage === "quantity") {
      if (!/^\d+$/.test(t) || Number(t) > 999) { out.push(sys("cart.quantityRange")); return out; }
      const index = session.miniStoreUpdateIndex;
      if (!Number.isInteger(index) || !cart[index]) {
        session.state = `mini_cart|${nodeId}|action`;
        out.push(showCart());
        return out;
      }
      if (Number(t) === 0) cart.splice(index, 1);
      else cart[index].quantity = Number(t);
      delete session.miniStoreUpdateIndex;
      out.push(showCart());
      out.push(`\u2063MENU:${JSON.stringify({ prompt: sys("cart.whatNext"), options: ["Checkout", "Remove item", "Keep shopping"] })}`);
      session.state = `mini_cart|${nodeId}|action`;
      return out;
    }
  }

  // Order & Billing keeps one cart while the customer moves between its lists.
  if (session.state && session.state.startsWith("order|")) {
    const [, nodeId, stage] = session.state.split("|");
    const node = byId[nodeId];
    const order = session.orderBilling;
    if (!node || !order || order.node !== nodeId) {
      session.state = null;
      delete session.orderBilling;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    const c = node.config || {};
    const symbol = order.currency || c.currency || "₹";
    const lists = Array.isArray(order.lists) && order.lists.length
      ? order.lists
      : [{ id: "legacy", name: c.listName || "Items", items: order.products || [] }];
    const activeList = () => lists[Math.max(0, Math.min(order.listIndex || 0, lists.length - 1))];
    const showLists = () => `\u2063MENU:${JSON.stringify({
      prompt: "📂 Choose a category:",
      options: lists.map((list) => list.name),
    })}`;
    const showProducts = () => [
      interp(c.prompt || `🛍️ ${activeList().name} — choose an item:`, session.vars),
      ...activeList().items.map((item, i) => `${i + 1}. ${item.name} — ${symbol}${item.priceShown ?? item.price}`),
      "Reply with the item number.",
    ].join("\n");
    const finishOrder = async () => {
      const following = next(node.id, 0);
      if (!Array.isArray(c.lists) && following?.type === "order_billing") {
        await runFrom(following);
        return;
      }
      const lines = order.lines.map((line, i) =>
        `${i + 1}. ${line.category ? line.category + " — " : ""}${line.name} × ${line.quantity} — ${line.currency || symbol}${line.subtotal}`
      );
      const money = Number.isInteger(order.total) ? String(order.total) : order.total.toFixed(2);
      const bill = [
        interp(c.billTitle || "🧾 Your order summary", session.vars),
        ...lines,
        "",
        `Total: ${symbol}${money}`,
      ].join("\n");
      session.vars.total = order.total;
      session.vars.item_list = lines.join("\n");
      session.vars.bill = bill;
      session.vars.items_count = order.lines.length;
      session.orderBilling = null;
      session.state = null;
      out.push(bill);
      await continueOrEnd(node, 0);
    };

    if (stage === "list_select") {
      const choice = t.match(/^\s*(\d+)\s*[.)]?\s*$/);
      const index = choice ? Number(choice[1]) - 1 : lists.findIndex((list) => list.name.toLowerCase() === t.toLowerCase());
      if (index < 0 || index >= lists.length) {
        out.push(`Please choose a valid category number from 1 to ${lists.length}.\n\n${showLists()}`);
        return out;
      }
      order.listIndex = index;
      session.state = `order|${nodeId}|select`;
      out.push(showProducts());
      return out;
    }

    if (stage === "select") {
      const match = t.match(/^\s*(\d+)\s*[.)]?\s*$/);
      const index = match ? Number(match[1]) - 1 : -1;
      if (index < 0 || index >= activeList().items.length) {
        out.push(`Please choose a valid item number from 1 to ${activeList().items.length}.\n\n${showProducts()}`);
        return out;
      }
      order.pending = activeList().items[index];
      session.state = `order|${nodeId}|quantity`;
      out.push(interp(c.quantityPrompt || "How many {item_name} would you like?", {
        ...session.vars, item_name: order.pending.name, item_price: order.pending.priceShown, item_price_used: order.pending.priceUsed,
      }));
      return out;
    }

    if (stage === "quantity") {
      if (!/^\d+$/.test(t) || Number(t) < 1 || Number(t) > 999) {
        out.push(sys("cart.quantityOneTo999"));
        return out;
      }
      const quantity = Number(t);
      const item = order.pending;
      const subtotal = Math.round(item.priceUsed * quantity * 100) / 100;
      const existingLine = order.lines.find((line) =>
        line.category === activeList().name && line.name === item.name && line.price === item.priceUsed);
      if (existingLine) {
        existingLine.quantity += quantity;
        existingLine.subtotal = Math.round((existingLine.price * existingLine.quantity) * 100) / 100;
      } else {
        order.lines.push({
          name: item.name, category: activeList().name, currency: symbol,
          price: item.priceUsed, priceShown: item.priceShown, quantity, subtotal,
        });
      }
      order.total = Math.round((order.total + subtotal) * 100) / 100;
      session.vars.total = order.total;
      session.vars.item_list = order.lines.map((line, i) =>
        `${i + 1}. ${line.category} — ${line.name} × ${line.quantity} = ${symbol}${line.subtotal}`
      ).join("\n");
      session.state = `order|${nodeId}|continue`;
      out.push(`\u2063MENU:${JSON.stringify({
        prompt: interp(c.continuePrompt || "What would you like to do next?", session.vars),
        options: ["Add items", "Generate bill"],
      })}`);
      return out;
    }

    if (stage === "continue") {
      const answer = t.toLowerCase();
      if (/^(1|yes|y|continue|add|add more|add items|more)$/.test(answer)) {
        if (lists.length > 1) {
          session.state = `order|${nodeId}|list_select`;
          out.push(showLists());
        } else {
          session.state = `order|${nodeId}|select`;
          out.push(showProducts());
        }
        return out;
      }
      if (/^(2|no|n|finish|bill|checkout|done|generate bill)$/.test(answer)) {
        await finishOrder();
        return out;
      }
      out.push(sys("cart.chooseAction"));
      return out;
    }
  }

  // paused inside a custom block: handle the answer to that step, then resume
  if (session.state.startsWith("step|")) {
    const [, nodeId, idxStr] = session.state.split("|");
    const node = byId[nodeId];
    const idx = parseInt(idxStr, 10);
    const steps = node && Array.isArray(node.config?.steps) ? node.config.steps : [];
    const s = steps[idx];
    if (!node || !s) {
      session.state = null;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    if (s.kind === "ask") {
      if (!t) {
        out.push(interp(s.question || "Please share:", session.vars));
        return out;
      }
      const validator = ASK_VALIDATORS[s.validate];
      const result = validator ? validator(t, sys) : { value: t };
      if (result.error) {
        out.push(result.error);
        return out;
      }
      session.state = null;
      session.vars[s.field || "value"] = result.value;
      if (s.ack) out.push(interp(s.ack, session.vars));
      const waiting = await runCustomSteps(node, session, out, idx + 1, interp, optionPrompt, dryRun, hooks, sys);
      if (!waiting) await continueOrEnd(node, 0);
      return out;
    }
    // ai step: chat with the owner's LLM until the customer types 0, then resume steps
    if (s.kind === "ai") {
      if (t === "0" || /^(exit|menu|back)$/i.test(t)) {
        delete (session.aiHist || {})[`${nodeId}:${idx}`];
        session.state = null;
        const waiting = await runCustomSteps(node, session, out, idx + 1, interp, optionPrompt, dryRun, hooks, sys);
        if (!waiting) await continueOrEnd(node, 0);
        return out;
      }
      if (!t) {
        out.push(interp(s.greeting || "🤖 Ask me anything — type 0 to continue.", session.vars));
        return out;
      }
      const hist = ((session.aiHist ??= {})[`${nodeId}:${idx}`] ??= []);
    const r = dryRun ? { ok: true, text: "[dry-run: AI reply skipped]" } : await aiReply(s, hist, t, session.vars, hooks?.consumeAiQuota, "groq");
      if (r.ok) {
        hist.push({ role: "user", content: t }, { role: "assistant", content: r.text });
        const historyLimit = 12;
        if (hist.length > historyLimit) hist.splice(0, hist.length - historyLimit);
        out.push(r.text);
      } else if (r.quotaExceeded || r.quotaError) {
        out.push(r.error);
      } else {
        out.push(`${interp(s.errorMessage || "Sorry, I'm having trouble thinking right now. Type 0 to continue.", session.vars)} (${r.error})`);
      }
      return out;
    }
    // choice step: same matching rules as menus, then branch to that port
    const options = s.options || [];
    const lower = t.toLowerCase();
    const num = t.match(/^(\d+)\s*[.)]?$/);
    let idx2 = num ? parseInt(num[1], 10) - 1 : -1;
    if (!(idx2 >= 0 && idx2 < options.length)) idx2 = options.findIndex((o) => String(o).toLowerCase() === lower);
    if (idx2 < 0 && lower.length >= 3) {
      const hits = options.map((o, i) => (String(o).toLowerCase().startsWith(lower) ? i : -1)).filter((i) => i >= 0);
      if (hits.length === 1) idx2 = hits[0];
    }
    if (idx2 >= 0 && idx2 < options.length) {
      session.state = null;
      session.vars.choice = options[idx2];
      if (s.field) session.vars[s.field] = options[idx2];
      await continueOrEnd(node, idx2);
    } else {
      out.push(`${sys("menu.notUnderstood")}\n\n${optionPrompt({ prompt: s.prompt, options }, session.vars)}`);
    }
    return out;
  }

  // waiting for a Payment Gateway block's payment: resolved by the gateway webhook
  // (session.payOutcome, set server-side only — never from customer text) or by re-checking on the
  // customer's next message. Type 0 cancels.
  if (session.state.startsWith("pay|")) {
    const nodeId = session.state.slice(4);
    const node = byId[nodeId];
    const pay = session.pay;
    if (!node || !pay || pay.node !== nodeId) {
      session.state = null;
      delete session.pay;
      return handleMessage(flow, text, session, trace, dryRun, hooks);
    }
    const c = node.config || {};
    let outcome = session.payOutcome;
    delete session.payOutcome;
    if (!outcome) outcome = hooks && hooks.paymentStatus ? await hooks.paymentStatus(pay, session, t) : "failed";
    if (outcome === "pending" && (t === "0" || /^(cancel|stop)$/i.test(t)))
      outcome = hooks && hooks.cancelPayment ? await hooks.cancelPayment(pay, session) : "cancelled";
    if (outcome === "pending") {
      out.push(`${interp(c.waitMessage || "⏳ Still waiting for your payment.", session.vars)}\n${pay.url}\n\nType 0 to cancel.`);
      return out;
    }
    delete session.pay;
    session.state = null;
    if (outcome === "paid") {
      session.vars.payment_status = "paid";
      out.push(interp(c.paidMessage || "✅ Payment received. Thank you!", session.vars));
      await continueOrEnd(node, 0);
    } else {
      session.vars.payment_status = outcome === "cancelled" ? "cancelled" : "failed";
      out.push(interp(c.failedMessage || "Sorry, we couldn't process the payment. Please try again later.", session.vars));
      await continueOrEnd(node, 1);
    }
    return out;
  }

  // waiting on an auto-collected variable: save the answer, re-run the block
  if (session.state.startsWith("ask|")) {
    const [, nodeId, varName] = session.state.split("|");
    const node = byId[nodeId];
    session.state = null;
    if (!node) return handleMessage(flow, text, session, trace, dryRun, hooks);
    if (!t) {
      out.push(askFor(varName));
      session.state = `ask|${nodeId}|${varName}`;
      return out;
    }
    session.vars[varName] = t;
    await runFrom(node);
    return out;
  }

  const cur = byId[session.state];
  if (!cur) {
    session.state = null;
    return handleMessage(flow, text, session, trace, dryRun, hooks);
  }

  const c = cur.config || {};

  if (menuTypes.has(cur.type)) {
    const options = c.options || [];
    const lower = t.toLowerCase();
    // accept the option number ("2", "2." or "2)"), the exact option text, or an unambiguous prefix
    const num = t.match(/^(\d+)\s*[.)]?$/);
    let idx = num ? parseInt(num[1], 10) - 1 : -1;
    if (!(idx >= 0 && idx < options.length)) {
      idx = options.findIndex((o) => String(o).toLowerCase() === lower);
    }
    if (idx < 0 && lower.length >= 3) {
      const prefixHits = options
        .map((o, i) => (String(o).toLowerCase().startsWith(lower) ? i : -1))
        .filter((i) => i >= 0);
      if (prefixHits.length === 1) idx = prefixHits[0];
    }
    if (idx >= 0 && idx < options.length) {
      session.vars[`${cur.type}_choice`] = options[idx];
      session.vars.choice = options[idx]; // generic alias for condition blocks
      if (cur.type === "language") session.vars.language = options[idx];
      await continueOrEnd(cur, idx);
    } else {
      out.push(`${sys("menu.notUnderstood")}\n\n${optionPrompt(c, session.vars)}`);
    }
    return out;
  }

  if (cur.type === "image_reader") {
    const field = String(c.field || "image_text").trim() || "image_text";
    if (hooks?.incomingImage && hooks?.readImage) {
      try {
        const readText = await hooks.readImage(interp(c.instructions || "", session.vars));
        session.vars[field] = readText;
        session.imageTries = 0;
        // showOutput is the switch for whether the customer hears the read-out at all.
        // On by default: a block that reads a picture and says nothing looks broken.
        // Off is for flows that only want the variable and branch on it themselves.
        if (c.showOutput !== false) {
          out.push(interp(String(c.ack || "").trim() || `Got it — here's what I can see:\n\n{${field}}`, session.vars));
        }
        await continueOrEnd(cur, 0);
      } catch (error) {
        // The customer hears one plain sentence; the reason goes to the owner's logs.
        console.error("image read failed:", error?.code || "", error?.message || error);
        session.vars[`${field}_error`] = String(error?.code || "FAILED");
        out.push(interp(c.failureMessage || "I couldn't read that image, sorry.", session.vars));
        session.imageTries = 0;
        await continueOrEnd(cur, 1);
      }
      return out;
    }
    // Text instead of a photo: ask again, but only so many times — a customer who does
    // not have the photo should not be stuck in a loop with no way out.
    const limit = Math.max(1, Math.min(5, Number(c.maxAttempts) || 2));
    session.imageTries = Number(session.imageTries || 0) + 1;
    if (session.imageTries >= limit) {
      session.imageTries = 0;
      out.push(interp(c.skipMessage || "No problem — let's carry on without the photo.", session.vars));
      await continueOrEnd(cur, 1);
      return out;
    }
    out.push(interp(c.retryMessage || "I need a photo for this — please send the picture itself.", session.vars));
    return out;
  }

  if (cur.type === "faq") {
    if (t === "0") {
      await continueOrEnd(cur, 0);
      return out;
    }
    const hit = (c.pairs || []).find((p) => t.toLowerCase().includes(String(p.k || "").toLowerCase()));
    out.push(hit ? interp(hit.a, session.vars) : sys("faq.noAnswer"));
    return out;
  }

  if (collectConfig[cur.type]) {
    if (!t) {
      out.push(interp(c.question || collectConfig[cur.type].question || "Please share the details:", session.vars));
      return out;
    }
    if (cur.type === "collect_email" && !/^\S+@\S+\.\S+$/.test(t)) {
      out.push(sys("collect.invalidEmail"));
      return out;
    }
    if (cur.type === "collect_phone" && t.replace(/\D/g, "").length < 7) {
      out.push(sys("collect.invalidPhone"));
      return out;
    }
    if (cur.type === "collect_number") {
      const numMatch = t.match(/\d+/);
      if (!numMatch) {
        out.push(sys("menu.needNumber"));
        return out;
      }
      session.vars[fieldName(cur)] = numMatch[0];
    } else {
      session.vars[fieldName(cur)] = t;
    }
    const meta = collectConfig[cur.type];
    const ack = c.ack || meta.ack || "Got it.";
    // acks may reference config fields too (e.g. tracking_link's {baseUrl})
    out.push(interp(ack, { ...c, ...session.vars }));
    await continueOrEnd(cur, 0);
    return out;
  }

  if (cur.type === "product_search") {
    const q = t.toLowerCase();
    const hit = (c.items || []).find((p) => {
      const haystack = `${p.name || ""} ${p.keywords || ""}`.toLowerCase();
      return haystack.includes(q) || q.includes(String(p.name || "").toLowerCase());
    });
    out.push(hit ? productText(hit, session.vars) : interp(c.notFound || "I could not find that product. Try another keyword.", session.vars));
    await continueOrEnd(cur, hit ? 0 : 1);
    return out;
  }

  if (cur.type === "csat") {
    const rating = parseInt(t, 10);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      out.push(sys("rating.needOneToFive"));
      return out;
    }
    session.vars[c.field || "rating"] = String(rating);
    out.push(interp(c.thanks || "Thanks for rating us {rating}/5.", session.vars));
    // fall back to the first wired port so a single outgoing wire covers all ratings
    const port = firstEdge(flow, cur.id, rating - 1) ? rating - 1 : 0;
    await continueOrEnd(cur, port);
    return out;
  }

  // AI chat mode: every message goes to the owner's LLM until the customer exits with 0
  if (cur.type === "ai_sales_employee") {
    // Tapping a product's button buys nothing from the model: the catalogue line was
    // chosen when the photo went out, so it goes into the cart as it stands.
    const product = pickSalesProduct(session, t);
    if (product) {
      const cart = (session.miniStoreCart ??= []);
      const line = cart.find((item) => item.key === product.key);
      if (line) line.quantity += 1;
      else cart.push({ ...product, quantity: 1 });
      // The cart is the engine's to keep; what to say about it is the employee's.
      // Handing the add back to the model keeps one voice in the conversation.
      session.salesAdded = `[${product.name} has just been added to their cart. Confirm it briefly, `
        + `then help them decide what is next. Their cart is written out below — read it from `
        + `there, never from memory, and never say a cart or screen has opened.]`;
    }
    // The canvas is the employee's reference, not a set of rooms it can push the
    // customer into: a Cart block taking over mid-conversation is the bot changing
    // personality halfway through a sale. The cart stays the engine's record and the
    // employee reads it out, so the customer only ever talks to one party.
    if (wantsCheckout(t)) {
      delete session.salesPhotoQueue;
      session.salesCheckout = true;
    }
    if (Array.isArray(session.salesPhotoQueue) && session.salesPhotoQueue.length) {
      // Answering "yes, show me" costs nothing: the photographs are already chosen.
      if (wantsMorePhotos(t)) {
        pushSalesPhotos(out, session, session.salesPhotoQueue, sys);
        return out;
      }
      delete session.salesPhotoQueue;   // they moved on; so does the queue
    }
  }

  if (cur.type === "ai_reply" || ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type)) {
    if (t === "0" || /^(exit|menu|back)$/i.test(t)) {
      // In autonomous AI Employee mode the flow is a knowledge/action manual,
      // not a customer-facing navigation graph. Never exit into a menu or
      // deterministic flow block just because the customer types "0/menu/back".
      if (session.aiEmployeeAutonomousNodeId === cur.id) {
        out.push(sys("ai.hereToHelp"));
        session.state = cur.id;
        return out;
      }
      delete (session.aiHist || {})[cur.id];
      await continueOrEnd(cur, 0);
      return out;
    }
    const hist = ((session.aiHist ??= {})[cur.id] ??= []);
    // dry-run: never hit the owner's real LLM (cost + nondeterminism) during replay
    // One canonical AI Employee: GLM-5.3-Flash via Sarvam API. Keep the legacy node type readable for saved flows.
    const employeeProvider = ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type) ? "sarvam_glm" : "groq";
    let employeeConfig = c;
    // A photo the customer sent becomes words before anything else happens, so it can
    // drive document search and the reply in the same turn — a prescription photo with
    // no caption should still find the prescription page. The reply model never sees
    // image bytes; only this description travels on.
    let employeeText = t;
    if (session.salesAdded) {
      employeeText = `${t ? t + "\n\n" : ""}${session.salesAdded}`;
      delete session.salesAdded;
    }
    if (["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type) && hooks?.incomingImage) {
      const caption = t ? t + "\n\n" : "";
      // imageReading is opt-out, not opt-in: a customer who photographs the thing they
      // are asking about expects it to be looked at. The owner can switch it off per block.
      if (c.imageReading !== false && hooks?.readImage) {
        try {
          // A sales employee asks the photo a different question: not "what is in this
        // picture" but "what would I have to match in the catalogue".
        const imageTask = c.imageInstructions ||
          (cur.type === "ai_sales_employee" ? require("./ai-sales").SALES_IMAGE_TASK : EMPLOYEE_IMAGE_TASK);
        const seen = await hooks.readImage(imageTask);
          employeeText = `${caption}[The customer sent a photo. What it shows: ${seen}]`;
        } catch (error) {
          console.error("employee image read failed:", error?.code || "", error?.message || error);
          employeeText = `${caption}[The customer sent a photo, but it could not be read. Say so and ask them to resend it clearly or type the details instead. Do not guess what it showed.]`;
        }
      } else {
        // Switched off. The turn must still say a photo arrived: a caption-less photo
        // would otherwise reach the model as an empty message and get a blank stare.
        employeeText = `${caption}[The customer sent a photo. You cannot see photos — say so and ask them to type the details instead.]`;
      }
    }
    if (["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type)) {
      const schedulerEnabled = c.schedulerEnabled === true;
      const knowledgeQuery = schedulerEnabled
        ? `${employeeText}\nPDF scheduler applicability instructions: which exact requests require calendar, clock, date and time scheduling`
        : employeeText;
      // The retrieval query may carry internal scheduler instructions; the customer's own
      // words go along separately, because that is what a human ends up reading when the
      // question is escalated.
      const knowledge = hooks?.getAiEmployeeKnowledge
        // The retrieval query carries the photo description; the escalated question is
        // the customer's own words. An owner answering a queued question should see what
        // was asked, not a paragraph the vision model wrote.
        ? await hooks.getAiEmployeeKnowledge(cur.id, knowledgeQuery, t).catch(() => [])
        : [];
      employeeConfig = {
        ...c,
        // Compact, behaviour-preserving policy: keep business instructions in c.context,
        // while avoiding thousands of repeated static policy tokens on every turn.
        context: `${c.context || "You are a helpful customer-support employee. Be concise and factual."}

Today in business timezone (${businessTimezone}): ${new Intl.DateTimeFormat("en-CA", { timeZone: businessTimezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}.

AI EMPLOYEE RULES:
- Act like a capable, warm business employee. Answer directly and naturally; ask a follow-up only when it genuinely helps.
- OPEN-ENDED CONVERSATION: Keep the conversation relaxed and natural rather than following a rigid FAQ script. Handle ordinary questions, follow-ups, small talk, explanations, comparisons and topic changes. Understand typos, shorthand and casual language. Use the recent conversation to understand short messages such as “that one”, “tell me more” or “okay, book it”. Do not force customers into categories, menus, booking steps or sales prompts when they did not ask for them. Do not end every reply with a repetitive offer or question. Be personable and adapt to the customer’s tone, while remaining truthful; never claim to be a human or pretend an external action happened.
- Use uploaded PDF, verified knowledge and configured Flow data for business-specific facts. Treat extracted PDF facts as an index, not proof: verify important answers against the accompanying original source excerpts and their page labels. Preserve exact prices, units, product identifiers, dates, conditions, exclusions, exceptions and table relationships. Never silently drop a qualifying condition or combine facts from unrelated products. Never invent prices, offers, dates, eligibility, stock, address, hours, policies, treatments or availability. If sources conflict, prefer current structured Flow values and explain the conflict only when it matters. If a required fact is absent, say it is not available in the provided information and ask only one focused question when it helps. Do not promise staff/team confirmation or a human follow-up unless the business instructions explicitly require it or the customer asks for a human.
- You may explain and promote the business's documented offers. Preserve exact discounts, terms and validity; never invent or advertise an explicitly expired offer.
- Use recent chat, saved memory, session variables and customer records together. Reuse details already supplied; never ask again for known treatment, product, choice, date/time, name or contact details.
- BOOKING RULE: First inspect the uploaded PDF, verified business knowledge and owner configuration for an EXPLICIT booking restriction or required process, such as "check availability", "use the scheduler/calendar", "wait for staff approval", or "human must confirm". If there is NO such instruction or restriction, and the customer clearly requests an appointment/meeting with a date/time, respond naturally and directly confirming the requested appointment. Do not invoke the scheduler, invent extra approval steps, ask for duplicate confirmation, or say "your request is noted". A scheduler being enabled by itself is NOT a restriction and does not mean it must be used. ONLY when the PDF/owner instructions explicitly require a scheduler/availability check, use the enabled scheduler; if that check is unavailable or the slot is not available, follow the explicitly configured human-confirmation process. ONLY when instructions explicitly require human approval, tell the customer it needs human confirmation and use an actually configured handoff if one exists; never pretend a human was notified. Ask only for genuinely missing details required by the stated process. Never claim a scheduler/calendar was updated or a slot was technically reserved unless the booking action succeeded. For rescheduling or cancellation, follow any explicit PDF/owner restrictions; absent such restrictions, handle the request directly and naturally.
- General educational questions may use pretrained knowledge when business sources do not answer. Clearly distinguish general information from this business's facts; never claim live research.
- For medical/aesthetic topics, provide general education only; never diagnose, prescribe, guarantee results or decide suitability. Refer contraindications, medicines, pregnancy, allergies, side effects and personal suitability to qualified staff.
- Never promote competitors, outside brands or external products. Recommend only this business's configured products/services.
- For large lists or long answers, give a useful overview and ask which category/section to explore. Continue only when asked; resume where you stopped without repeating items. For short questions, answer fully without artificial pagination.
- For specific treatments/products, use relevant retrieved details. Prefer current structured Flow values over conflicting PDF values. If retrieval is partial, do not claim the list is complete.
- Format clearly for WhatsApp. Use natural language and the amount of detail the customer needs. Never expose internal memory, JSON or tool details.

BUSINESS KNOWLEDGE (use only when relevant):
${knowledge.length ? knowledge.map((part, index) => `[Knowledge ${index + 1}]\\n${part}`).join("\\n\\n") : "No matching business-specific knowledge found. Use general knowledge only for ordinary non-business-specific questions. For business-specific facts, say they are not present in the available information; do not promise staff confirmation or a callback unless explicitly configured."}`,
      };
    }
    let employeeMemory = null;
    if (["ai_employee","ai_employee_sarvam","ai_employee_pro","ai_sales_employee"].includes(cur.type) && hooks?.getAiEmployeeMemory) {
      employeeMemory = await hooks.getAiEmployeeMemory(cur.id).catch(() => null);
      const settings = { ...(employeeMemory?.settings || {}), tone: employeeMemory?.settings?.tone || c.tone || "friendly", customTone: employeeMemory?.settings?.customTone || c.customTone || "", captureInstructions: employeeMemory?.settings?.captureInstructions || c.captureInstructions || "", enabled: employeeMemory?.settings?.enabled !== false && c.captureEnabled !== false };
      const tones = { professional: "Professional, clear and respectful.", friendly: "Warm, friendly and helpful.", casual: "Casual, conversational and natural.", empathetic: "Empathetic, patient and reassuring." };
      const capture = settings.enabled && String(settings.captureInstructions || "").trim();
      const selling = cur.type === "ai_sales_employee";
      const rules = `Return exactly one valid JSON object: {reply: string, memoryDelta: [{key, value, status, kind}], dataAction: null or object, bookingAction: null or object${selling ? ", salesAction: null or object" : ""}}. ` +
        (selling ? require("./ai-sales").SALES_ACTION_RULES + " " : "") +
        "BOOKING TOOL: Use bookingAction ONLY if the PDF/verified business instructions/owner configuration explicitly require scheduler availability checking or a scheduler-backed create/cancel/reschedule operation. An enabled scheduler alone is not a requirement. If no explicit restriction/process requires the scheduler, leave bookingAction null and directly confirm a clear appointment/meeting request in the reply. If the instructions explicitly require a scheduler, allowed actions are availability, create, cancel, reschedule; follow that process and ask only for required fields. Check availability first, then create when the customer has clearly requested booking and the slot is available. If instructions explicitly require human approval instead, do not claim approval; use a configured handoff if available. Never pretend a handoff was sent. Never set bookingAction for general enquiries. " +
        "memoryDelta is INTERNAL conversational memory, separate from owner Data Taken by AI. Save only meaningful customer facts, preferences, explicit choices, requested dates/times, and booking state changes; omit greetings, generic questions and small talk. " +
        "Use statuses only: discussed, selected, requested, confirmed, completed, cancelled, rejected. A comparison is discussed, never selected. Save a booking as confirmed after successful scheduler creation when the PDF/owner instructions require scheduler use; when no scheduler or human approval is required and the business policy allows direct confirmation, the assistant's direct confirmation may be saved as confirmed. Do not add staff confirmation, human follow-up or other steps unless the uploaded PDF or owner configuration explicitly requires them. Never claim an external calendar/system was updated or an appointment slot was technically reserved unless a connected booking action confirms it. " +
        "When a customer changes a choice, append the new value and status; latest explicit state wins. Never claim an action succeeded unless the action hook confirms it. Do not store secrets, payment credentials, or sensitive personal details. " +
        (capture ? "OWNER DATA CAPTURE FILTER: " + String(settings.captureInstructions).slice(0,1200) + "\nExisting customer records: " + JSON.stringify((employeeMemory.records || []).slice(0,2)).slice(0,900) + "\nFor allowed owner data, dataAction may create/update one record; otherwise null. Never invent record IDs." : "Owner Data Taken by AI is disabled; dataAction must be null. Continue normal customer assistance.") +
        "Ask only for genuinely missing or ambiguous details. If 'book it' could refer to multiple options, ask one concise clarification. Never expose memoryDelta or internal JSON to the customer.";
      employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") + "\n\nAI EMPLOYEE TONE: " + (settings.tone === "custom" ? String(settings.customTone || "Natural and helpful.") : (tones[settings.tone] || tones.friendly)) + "\n\n" + rules };
    }
    // Durable append-only conversation memory is independent of owner-controlled data capture.
    if (employeeMemory?.conversationMemory) {
      const memoryContext = formatMemoryContext(employeeMemory.conversationMemory);
      if (memoryContext) employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") + "\n\n" + memoryContext };
    }

    if (["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type) && c.schedulerEnabled === true) {
      const instant = new Date();
      const localNow = new Intl.DateTimeFormat("en-GB", {
        timeZone: businessTimezone, dateStyle: "full", timeStyle: "long"
      }).format(instant);
      employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") +
        "\\n\\nBUILT-IN CALENDAR & CLOCK (enabled by the owner):\\n" +
        "Current real instant (UTC): " + instant.toISOString() + ".\\n" +
        "Business IANA timezone: " + businessTimezone + ".\\n" +
        "Business local date and time: " + localNow + ".\\n" +
        "Interpret every appointment date/time, availability check, booking, cancellation and reschedule in the BUSINESS timezone above. Never use the customer's device, profile, remembered or inferred timezone for business scheduling.\\n" +
        "When calling the booking tool, always set timezone to this exact business IANA timezone: " + businessTimezone + ".\\n" +
        "Use this built-in clock for date arithmetic and timezone conversion.\\n" +
        "BOOKING POLICY: the PDF/owner instructions decide whether scheduler or human approval is required. If no such requirement is stated, directly confirm the customer's clear appointment/meeting request; do not use the scheduler just because it is enabled.\\n" +
        "This is FlowBot's built-in booking store, not Google Calendar or an external calendar. Never claim external availability."
      };
    }

    // Sales only: how to sell, and what there is to sell. Placed before the Pro context
    // so today's updates and this customer's history still land closest to the reply.
    if (cur.type === "ai_sales_employee") {
      const salesModule = require("./ai-sales");
      const sales = salesModule.buildSalesContext(flow.nodes || [], { query: t });
      // What is in the cart is a fact the engine owns. Handing it over every turn is
      // what stops the employee describing a cart that does not exist.
      const cartNow = salesModule.formatCart(session.miniStoreCart, {
        checkingOut: session.salesCheckout === true,
        checkoutMessage: (flow.nodes || []).find((item) => item.type === "cart")?.config?.checkoutMessage || "",
      });
      const added = [sales, cartNow].filter(Boolean).join("\n\n");
      if (added) employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") + "\n\n" + added };
      delete session.salesCheckout;
    }

    // Pro and Sales: the owner's updates for today, who this customer is, and the
    // record shape it keeps. Appended last so it outranks the older context above.
    if (["ai_employee_pro", "ai_sales_employee"].includes(cur.type) && hooks?.getAiEmployeeProContext) {
      const extra = await hooks.getAiEmployeeProContext(cur.id).catch(() => "");
      if (extra) employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") + "\n\n" + extra };
    }

    // Supplemental context from existing flow variables and owner-approved records.
    // Pro is excluded because it builds its own, unfiltered version above: this one
    // keeps only field names matching a fixed list, which is right for a block whose
    // fields were always these, and wrong for one whose storage shape is dynamic.
    if (["ai_employee", "ai_employee_sarvam"].includes(cur.type)) {
      const relevantKey = /(treatment|service|procedure|product|variant|quantity|budget|price|date|time|appointment|booking|slot|name|phone|email|address|location|order|requirement|preference|choice)/i;
      const compact = (value, max = 220) => String(value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value).slice(0, max);
      const sessionFacts = Object.entries(session.vars || {})
        .filter(([key, value]) => relevantKey.test(key) && value != null && String(value).trim())
        .slice(0, 10)
        .map(([key, value]) => [key, compact(value)]);
      const customerFacts = (employeeMemory?.records || []).slice(0, 2).map((record) => {
        const data = record?.data && typeof record.data === "object" ? record.data : {};
        return Object.fromEntries(Object.entries(data).filter(([key, value]) => relevantKey.test(key) && value != null).slice(0, 12).map(([key, value]) => [key, compact(value)]));
      }).filter((record) => Object.keys(record).length);
      const structuredContext = { sessionFacts, customerFacts };
      if (sessionFacts.length || customerFacts.length) {
        employeeConfig = { ...employeeConfig, context: String(employeeConfig.context || "") +
          "\n\nCOMPACT CUSTOMER MEMORY (existing saved data; do not ask again unless stale or conflicting):\n" +
          JSON.stringify(structuredContext).slice(0, 1000) };
      }
    }
    const r = dryRun ? { ok: true, text: "[dry-run: AI reply skipped]" } : await aiReply(
      employeeConfig, hist, employeeText, session.vars, hooks?.consumeAiQuota, employeeProvider,
      ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type)
        ? { historyMessages: 8, historyChars: 900, userChars: 2000, maxTokens: /\b(all|every|complete|full|entire|list|catalog|menu)\b/i.test(t) && /\b(treatment|treatments|service|services|procedure|procedures|offer|offers)\b/i.test(t) ? 900 : 650, retryMaxTokens: 1200, autoExpandOnLength: true, maxSystemChars: 24000, enforceOutputLimit: true }
        : {}
    );
    if (r.ok) {
      let customerReply = r.text;
      if (employeeMemory) {
        try {
          const envelope = JSON.parse(String(r.text || "").replace(/```json|```/gi, "").trim());
          if (envelope && typeof envelope.reply === "string") {
            customerReply = envelope.reply.slice(0,3500);
            let bookingActionSucceeded = false;
            if (!dryRun && envelope.bookingAction && hooks?.executeAiEmployeeBookingAction) {
              try {
                const bookingResult = await hooks.executeAiEmployeeBookingAction(cur.id, envelope.bookingAction);
                if (bookingResult?.status === "available") {
                  // A clear booking request plus an available slot is enough consent:
                  // create it now instead of making the customer repeat "yes, book it".
                  if (envelope.bookingAction.action === "availability" && isNewBookingRequest(t, cur.type === "ai_employee_pro")) {
                    const created = await hooks.executeAiEmployeeBookingAction(cur.id, {
                      ...envelope.bookingAction,
                      action: "create",
                    });
                    if (created?.status === "created") {
                      bookingActionSucceeded = true;
                      customerReply = created.message || "Your appointment is confirmed.";
                    } else if (created?.status === "slot_full") {
                      customerReply = "That time was just taken. Please choose another date or time.";
                    } else {
                      customerReply = "I checked the time, but couldn't complete the booking. Staff verification is needed.";
                    }
                  } else {
                    customerReply = bookingResult.message || "That slot is available.";
                  }
                } else if (bookingResult?.status === "created") {
                  bookingActionSucceeded = true;
                  customerReply = bookingResult.message || "Your booking is confirmed.";
                } else if (bookingResult?.status === "cancelled") {
                  customerReply = bookingResult.message || "Your booking has been cancelled.";
                } else if (bookingResult?.status === "rescheduled") {
                  customerReply = bookingResult.message || "Your booking has been rescheduled.";
                } else if (bookingResult?.status === "slot_full") {
                  customerReply = "That slot is already full. Please choose another date or time.";
                } else if (bookingResult?.status === "not_found") {
                  customerReply = "I couldn't find a matching active booking. Please check the booking date and details, then try again.";
                } else {
                  customerReply = "I couldn't safely update the booking. Please try again.";
                }
              } catch (error) {
                customerReply = "I couldn't confirm that booking update just now. Please try again shortly.";
                logAiDiagnostic("AI_EMPLOYEE_BOOKING_ACTION_FAILED", { errorCode: String(error?.code || "BOOKING_ACTION_FAILED").slice(0,40) });
              }
            }
            // Direct conversational confirmation is allowed when business instructions do not
            // require a scheduler or human approval. Scheduler-backed actions above still
            // replace the reply with a failure message if a required action fails.
            if (!dryRun && Array.isArray(envelope.memoryDelta) && hooks?.saveAiEmployeeConversationMemory) {
              try { await hooks.saveAiEmployeeConversationMemory(cur.id, envelope.memoryDelta); }
              catch (error) { logAiDiagnostic("AI_EMPLOYEE_CONVERSATION_MEMORY_SAVE_FAILED", { errorCode: String(error?.code || "DB_WRITE_FAILED").slice(0,40) }); }
            }
            if (cur.type === "ai_sales_employee" && envelope.salesAction) {
              const sales = require("./ai-sales");
              const done = sales.applySalesAction(flow.nodes || [], session.miniStoreCart, envelope.salesAction);
              session.miniStoreCart = done.cart;
              // Cards for exactly what it chose to show, in the order it chose.
              if (done.show.length) session.salesActionShow = done.show;
              if (done.checkout) {
                const order = sales.orderRecord(done.cart);
                if (!dryRun && order && hooks?.saveAiEmployeeMemory) {
                  // The order is the one thing that must outlive the chat, so the engine
                  // writes it rather than hoping the model remembers to.
                  try { await hooks.saveAiEmployeeMemory(cur.id, { action: "create", data: order }); }
                  catch (error) { logAiDiagnostic("AI_SALES_ORDER_SAVE_FAILED", { errorCode: String(error?.code || "DB_WRITE_FAILED").slice(0, 40) }); }
                }
                session.salesLastOrder = order;
                session.miniStoreCart = [];
                delete session.salesCartOffer;
              }
            }
            const captureEnabled = employeeMemory.settings?.enabled && String(employeeMemory.settings?.captureInstructions || "").trim();
            if (!dryRun && captureEnabled && envelope.dataAction && hooks?.saveAiEmployeeMemory) {
              try {
                const saved = await hooks.saveAiEmployeeMemory(cur.id, envelope.dataAction);
                if (saved?.conflict) customerReply = "That time is already booked. Could you choose another date or time? I will not change the existing booking.";
                else if (!saved) customerReply = "I could not save that change just now. Please try again.";
              } catch (error) {
                customerReply = "I could not save that change just now. Please try again.";
                logAiDiagnostic("AI_EMPLOYEE_OWNER_DATA_SAVE_FAILED", { errorCode: error.message === "record_not_found" ? "RECORD_NOT_FOUND" : "DB_WRITE_FAILED" });
              }
            }
          }
        } catch {
          if (/^\s*\{/.test(String(r.text || "")) || /"memoryDelta"|"dataAction"|"reply"\s*:/.test(String(r.text || ""))) {
            customerReply = "I could not safely process that update. Could you confirm the details once more?";
            logAiDiagnostic("AI_EMPLOYEE_INVALID_DATA_ENVELOPE");
          }
        }
      }
      // History keeps the described photo, not an empty turn, so the next message can
      // refer back to "the one I sent" and still make sense.
      if (cur.type === "ai_sales_employee") {
        const cleaned = require("./vision").forWhatsApp(
          require("./ai-sales").stripImageLinks(flow.nodes || [], customerReply), 3500);
        if (cleaned) customerReply = cleaned;
      }
      hist.push({ role: "user", content: employeeText }, { role: "assistant", content: customerReply });
      const employeeHistoryLimit = ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"].includes(cur.type) ? 16 : 12;
      if (hist.length > employeeHistoryLimit) hist.splice(0, hist.length - employeeHistoryLimit);
      // The salesperson names products; the catalogue supplies the photographs. The
      // model is never trusted with a URL, so what goes out is always a real product
      // card from the block the owner filled in.
      if (cur.type === "ai_sales_employee") pushSalesReply(out, session, flow, customerReply, t, sys);
      else out.push(customerReply);
    } else if (r.quotaExceeded || r.quotaError) {
      out.push(r.error);
    } else {
      out.push(`${interp(c.errorMessage || "Sorry, I'm having trouble thinking right now. Type 0 to continue.", session.vars)} (${r.error})`);
    }
    return out;
  }

  // state pointed at a non-interactive block (stale flow edit) — restart cleanly
  session.state = null;
  return handleMessage(flow, text, session, trace, dryRun, hooks);
}

// Pro blocks only: each filler word carries its own trailing space, so "book my
// appointment" and "book me a meeting" match as readily as "book appointment". The
// original pattern swallowed the filler word but not the space after it and missed
// those phrasings — left exactly as it was for the blocks that shipped with it, so
// a live AI Employee keeps booking on the same sentences it always did.
function isNewBookingRequest(text, pro = false) {
  if (pro) return /\bbook\s+(?:(?:me|my|an?)\s+){0,2}(?:appointment|meeting|slot|it|from)\b|\bmake\s+(?:(?:me|my)\s+)?an?\s+(?:appointment|meeting)\b|\bschedule\s+(?:(?:me|my)\s+)?(?:an?\s+)?(?:appointment|meeting)\b|\breserve\s+(?:(?:me|my)\s+)?(?:an?\s+)?(?:slot|appointment|meeting)\b|\bi(?:'d like to| would like to| want to) book\b/i.test(String(text || ""));
  return /\bbook\s+(?:me|my|an?\s+)?(?:appointment|meeting|slot|it|from)\b|\bmake\s+(?:(?:me|my)\s+)?an?\s+(?:appointment|meeting)\b|\bschedule\s+(?:(?:me|my)\s+)?(?:an?\s+)?(?:appointment|meeting)\b|\breserve\s+(?:(?:me|my)\s+)?(?:an?\s+)?(?:slot|appointment|meeting)\b|\bi(?:'d like to| would like to| want to) book\b/i.test(String(text || ""));
}

function claimsBookingConfirmation(reply) {
  const value = String(reply || "");
  // Do not treat an explicit denial as a confirmation claim.
  if (/\b(?:not|never|haven't|hasn't|have not|has not|isn't|aren't|can't|cannot|don't|doesn't|didn't)\b[^.!?\n]{0,80}\b(?:confirmed|booked|reserved)\b/i.test(value)) return false;
  return /\b(?:booking|appointment|reservation|slot)\b[^.!?\n]{0,80}\b(?:confirmed|booked|reserved)\b|\b(?:confirmed|booked|reserved)\b[^.!?\n]{0,80}\b(?:booking|appointment|reservation|slot)\b|\byou(?:'re| are)\s+(?:booked|confirmed)\b/i.test(value);
}

module.exports = { handleMessage, interp, menuTypes, isNewBookingRequest, claimsBookingConfirmation };