// ============================================================
// Bring-your-own-gateway payments (Razorpay + Stripe).
//
// Every bot owner connects THEIR OWN gateway account: keys live per bot in
// flows.payments (secrets AES-256-GCM encrypted with PAYMENT_ENC_KEY), money
// goes straight to the owner's gateway, and the platform is never the
// merchant. Each bot has its own webhook URL:
//   POST /payments/webhook/:flowId/:provider
// A webhook is verified with THAT bot's webhook secret and may only touch
// payments that belong to THAT bot, so bots can never see or affect each other.
//
// The engine (engine.js) knows nothing about gateways — it calls the hooks
// built here, so exported bot code (which embeds engine.js only) still runs.
// ============================================================

const crypto = require("crypto");

const PROVIDERS = ["razorpay", "stripe"];
const SECRET_FIELDS = { razorpay: ["keySecret", "webhookSecret"], stripe: ["secretKey", "webhookSecret"] };
const ALL_FIELDS = { razorpay: ["keyId", "keySecret", "webhookSecret"], stripe: ["secretKey", "webhookSecret"] };

const RAZORPAY_BASE = (process.env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1").replace(/\/+$/, "");
const STRIPE_BASE = (process.env.STRIPE_API_BASE || "https://api.stripe.com/v1").replace(/\/+$/, "");

/* ------------------------------------------------------------------ */
/* Encryption of stored secrets                                       */
/* ------------------------------------------------------------------ */

// PAYMENT_ENC_KEY: 64 hex chars, 32-byte base64, or any passphrase of 32+ chars.
function encKey() {
  const raw = String(process.env.PAYMENT_ENC_KEY || "").trim();
  if (!raw) return null;
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  if (/^[A-Za-z0-9+/]{43}=$/.test(raw)) {
    const b = Buffer.from(raw, "base64");
    if (b.length === 32) return b;
  }
  if (raw.length >= 32) return crypto.createHash("sha256").update(raw).digest();
  return null;
}

const hasEncKey = () => !!encKey();

// The AAD binds a ciphertext to (bot, provider, field): a blob copied into
// another bot's row, or another field, fails to decrypt.
const aad = (botId, provider, field) => Buffer.from(`flowbot-pay:${botId}:${provider}:${field}`);

function encrypt(plain, botId, provider, field) {
  const key = encKey();
  if (!key) throw Object.assign(new Error("PAYMENT_ENC_KEY is not configured on the server (needs 32+ chars)."), { status: 503 });
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad(botId, provider, field));
  const ct = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

function decrypt(blob, botId, provider, field) {
  const key = encKey();
  if (!key) throw Object.assign(new Error("PAYMENT_ENC_KEY is not configured on the server."), { status: 503 });
  const [v, iv, tag, ct] = String(blob || "").split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("corrupt payment secret");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAAD(aad(botId, provider, field));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

// rzp_live_Ab12…wxyz → rzp_live_****wxyz ; anything else → ****wxyz
function mask(s) {
  const v = String(s || "");
  if (!v) return "";
  const m = /^((?:rzp|sk|rk|pk)_(?:test|live)_|whsec_)/.exec(v);
  return `${m ? m[1] : ""}****${v.slice(-4)}`;
}

/* ------------------------------------------------------------------ */
/* Settings (flows.payments JSONB)                                    */
/* ------------------------------------------------------------------ */

const VALIDATORS = {
  razorpay: {
    keyId: [/^rzp_(test|live)_[A-Za-z0-9]{6,}$/, "Razorpay Key ID looks like rzp_test_xxxxxxxx or rzp_live_xxxxxxxx"],
    keySecret: [/^\S{10,}$/, "Razorpay Key Secret is too short"],
    webhookSecret: [/^\S{8,}$/, "Webhook secret must be at least 8 characters (no spaces)"],
  },
  stripe: {
    secretKey: [/^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/, "Stripe secret key looks like sk_test_… or sk_live_… (restricted rk_ keys work too)"],
    webhookSecret: [/^whsec_\S{8,}$/, "Stripe webhook signing secret starts with whsec_"],
  },
};

const isMasked = (v) => typeof v === "string" && v.includes("****");

/**
 * Merge an owner's submitted settings into the stored object. Empty or masked
 * values keep what is already stored; new secrets are validated and encrypted.
 * Never stores plain text — throws if PAYMENT_ENC_KEY is missing.
 */
function mergeSettings(botId, existing, input) {
  const out = { provider: existing?.provider || "razorpay", currency: existing?.currency || "INR" };
  for (const p of PROVIDERS) if (existing?.[p]) out[p] = { ...existing[p] };
  const body = input || {};
  if (body.provider !== undefined) {
    if (!PROVIDERS.includes(body.provider)) throw Object.assign(new Error("provider must be razorpay or stripe"), { status: 400 });
    out.provider = body.provider;
  }
  if (body.currency !== undefined) {
    const cur = String(body.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur)) throw Object.assign(new Error("currency must be a 3-letter code like INR or USD"), { status: 400 });
    out.currency = cur;
  }
  for (const p of PROVIDERS) {
    const sub = body[p];
    if (!sub || typeof sub !== "object") continue;
    out[p] = out[p] || {};
    for (const f of ALL_FIELDS[p]) {
      const v = sub[f];
      if (typeof v !== "string") continue;
      const val = v.trim();
      if (!val || isMasked(val)) continue; // keep existing
      const [re, msg] = VALIDATORS[p][f];
      if (!re.test(val)) throw Object.assign(new Error(msg), { status: 400 });
      out[p][f] = SECRET_FIELDS[p].includes(f) || f === "keyId" ? encrypt(val, botId, p, f) : val;
    }
  }
  out.updatedAt = new Date().toISOString();
  return out;
}

function clearProvider(existing, provider) {
  const out = { ...(existing || {}) };
  delete out[provider];
  out.updatedAt = new Date().toISOString();
  return out;
}

/** Decrypted credentials for one provider, or null when incomplete. Server-side use only. */
function getCreds(botId, settings, provider) {
  const s = settings?.[provider];
  if (!s) return null;
  try {
    const c = {};
    for (const f of ALL_FIELDS[provider]) if (s[f]) c[f] = decrypt(s[f], botId, provider, f);
    return c;
  } catch {
    return null;
  }
}

const payReady = (creds, provider) =>
  !!creds && (provider === "razorpay" ? !!(creds.keyId && creds.keySecret) : !!creds.secretKey);

const modeOf = (v) => (/_live_/.test(v || "") ? "live" : /_test_/.test(v || "") ? "test" : "unknown");

/** What the browser may see: masked values + readiness flags. Never plaintext secrets. */
function publicView(botId, settings, baseUrl) {
  const view = {
    encryptionReady: hasEncKey(),
    provider: settings?.provider || "razorpay",
    currency: settings?.currency || "INR",
    providers: {},
  };
  for (const p of PROVIDERS) {
    const creds = getCreds(botId, settings, p) || {};
    const keyForMode = p === "razorpay" ? creds.keyId : creds.secretKey;
    view.providers[p] = {
      configured: payReady(creds, p),
      hasWebhookSecret: !!creds.webhookSecret,
      mode: keyForMode ? modeOf(keyForMode) : null,
      masked: Object.fromEntries(ALL_FIELDS[p].map((f) => [f, mask(creds[f])])),
      webhookUrl: `${baseUrl}/payments/webhook/${botId}/${p}`,
    };
  }
  return view;
}

/* ------------------------------------------------------------------ */
/* Money helpers                                                      */
/* ------------------------------------------------------------------ */

const ZERO_DECIMAL = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);

/** "1,499.50" / "₹499" → minor units (paise/cents). null when not a positive amount. */
function toMinor(amount, currency) {
  const cleaned = String(amount ?? "").replace(/[^\d.]/g, "");
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
  const minor = ZERO_DECIMAL.has(currency) ? Math.round(n) : Math.round(n * 100);
  return minor > 0 ? minor : null;
}

function amountLabel(minor, currency) {
  const major = ZERO_DECIMAL.has(currency) ? Number(minor) : Number(minor) / 100;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(major);
  } catch {
    return `${major} ${currency}`;
  }
}

const clampExpiry = (m) => Math.min(600, Math.max(30, parseInt(m, 10) || 60)); // minutes

/* ------------------------------------------------------------------ */
/* Gateway adapters                                                   */
/* ------------------------------------------------------------------ */

async function call(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON body */ }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: {}, networkError: e.name === "AbortError" ? "timeout" : "network error" };
  } finally {
    clearTimeout(timer);
  }
}

const gatewayError = (r, pick) =>
  r.networkError || (r.status === 401 || r.status === 403 ? "the gateway rejected these keys" : pick(r.data) || `gateway error HTTP ${r.status}`);

const adapters = {
  razorpay: {
    auth: (c) => "Basic " + Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64"),
    async createLink(c, p) {
      const r = await call(`${RAZORPAY_BASE}/payment_links`, {
        method: "POST",
        headers: { Authorization: this.auth(c), "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: p.amountMinor,
          currency: p.currency,
          accept_partial: false,
          reference_id: p.id,
          description: String(p.description || "Payment").slice(0, 200),
          expire_by: Math.floor(p.expiresAt / 1000),
          reminder_enable: false,
          notify: { sms: false, email: false },
          notes: { flowbot_payment_id: p.id, flowbot_bot_id: p.botId },
        }),
      });
      if (!r.ok || !r.data.id || !r.data.short_url)
        return { ok: false, error: gatewayError(r, (d) => d?.error?.description) };
      return { ok: true, ref: r.data.id, url: r.data.short_url };
    },
    async getStatus(c, ref) {
      const r = await call(`${RAZORPAY_BASE}/payment_links/${encodeURIComponent(ref)}`, { headers: { Authorization: this.auth(c) } });
      if (!r.ok) return { ok: false, error: gatewayError(r, (d) => d?.error?.description) };
      const s = r.data.status;
      return { ok: true, status: s === "paid" ? "paid" : s === "expired" || s === "cancelled" ? "failed" : "pending", amountMinor: r.data.amount_paid };
    },
    verify(raw, headers, c) {
      if (!c.webhookSecret) return false;
      const expected = crypto.createHmac("sha256", c.webhookSecret).update(raw).digest("hex");
      return safeEq(expected, String(headers["x-razorpay-signature"] || ""));
    },
    parse(raw, headers) {
      let b;
      try { b = JSON.parse(raw.toString("utf8")); } catch { return null; }
      const ent = b?.payload?.payment_link?.entity;
      const type = String(b?.event || "");
      const eventId = String(headers["x-razorpay-event-id"] || crypto.createHash("sha256").update(raw).digest("hex"));
      let status = null;
      if (type === "payment_link.paid" && (!ent?.status || ent.status === "paid")) status = "paid";
      else if (type === "payment_link.expired") status = "expired";
      else if (type === "payment_link.cancelled") status = "cancelled";
      return { eventId, type, ref: ent?.id || null, status, amountMinor: status === "paid" && Number.isFinite(Number(ent?.amount_paid)) ? Number(ent.amount_paid) : null, currency: ent?.currency };
    },
  },

  stripe: {
    auth: (c) => `Bearer ${c.secretKey}`,
    async createLink(c, p, extra) {
      const f = new URLSearchParams();
      f.set("mode", "payment");
      f.set("client_reference_id", p.id);
      f.set("success_url", extra.successUrl);
      f.set("cancel_url", extra.cancelUrl);
      f.set("expires_at", String(Math.floor(p.expiresAt / 1000)));
      f.set("line_items[0][quantity]", "1");
      f.set("line_items[0][price_data][currency]", p.currency.toLowerCase());
      f.set("line_items[0][price_data][unit_amount]", String(p.amountMinor));
      f.set("line_items[0][price_data][product_data][name]", String(p.description || "Payment").slice(0, 200));
      f.set("metadata[flowbot_payment_id]", p.id);
      f.set("metadata[flowbot_bot_id]", p.botId);
      const r = await call(`${STRIPE_BASE}/checkout/sessions`, {
        method: "POST",
        headers: { Authorization: this.auth(c), "Content-Type": "application/x-www-form-urlencoded" },
        body: f.toString(),
      });
      if (!r.ok || !r.data.id || !r.data.url) return { ok: false, error: gatewayError(r, (d) => d?.error?.message) };
      return { ok: true, ref: r.data.id, url: r.data.url };
    },
    async getStatus(c, ref) {
      const r = await call(`${STRIPE_BASE}/checkout/sessions/${encodeURIComponent(ref)}`, { headers: { Authorization: this.auth(c) } });
      if (!r.ok) return { ok: false, error: gatewayError(r, (d) => d?.error?.message) };
      const d = r.data;
      return { ok: true, status: d.payment_status === "paid" ? "paid" : d.status === "expired" ? "failed" : "pending", amountMinor: d.amount_total };
    },
    // Stripe-Signature: t=<unix>,v1=<hmac>[,v1=<hmac>…]; signed payload = `${t}.${rawBody}`
    verify(raw, headers, c, toleranceSec = 300) {
      if (!c.webhookSecret) return false;
      const header = String(headers["stripe-signature"] || "");
      const parts = header.split(",").map((x) => x.trim().split("="));
      const t = parts.find(([k]) => k === "t")?.[1];
      const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
      if (!t || !sigs.length || !/^\d+$/.test(t)) return false;
      if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
      const expected = crypto.createHmac("sha256", c.webhookSecret).update(`${t}.`).update(raw).digest("hex");
      return sigs.some((s) => safeEq(expected, s));
    },
    parse(raw) {
      let b;
      try { b = JSON.parse(raw.toString("utf8")); } catch { return null; }
      const o = b?.data?.object || {};
      const type = String(b?.type || "");
      let status = null;
      if (type === "checkout.session.completed") status = o.payment_status === "paid" ? "paid" : null; // delayed methods wait for async_payment_*
      else if (type === "checkout.session.async_payment_succeeded") status = "paid";
      else if (type === "checkout.session.async_payment_failed") status = "failed";
      else if (type === "checkout.session.expired") status = "expired";
      return { eventId: String(b?.id || ""), type, ref: o.id || null, status, amountMinor: status === "paid" && Number.isFinite(Number(o.amount_total)) ? Number(o.amount_total) : null, currency: String(o.currency || "").toUpperCase() };
    },
  },
};

function safeEq(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ------------------------------------------------------------------ */
/* Orchestration used by the engine hooks and the routes              */
/* ------------------------------------------------------------------ */

const baseUrl = () => (process.env.PUBLIC_BASE_URL || process.env.PUBLIC_URL || process.env.APP_URL || require("./seo").CANONICAL).replace(/\/+$/, "");
const newId = () => "pay_" + crypto.randomBytes(8).toString("hex");

const PENDING_FINAL = { paid: "paid", failed: "failed", expired: "failed", cancelled: "failed" };
const toOutcome = (status) => PENDING_FINAL[status] || "pending";

/**
 * Create a payment link for `flow`. Used by the engine hook (a customer reached
 * a Payment Gateway block) and by "Test connection" (test: true, no session).
 */
async function createPayment(store, flow, p) {
  const currency = String(p.currency || flow.payments?.currency || "INR").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "invalid currency" };
  const amountMinor = toMinor(p.amount, currency);
  if (!amountMinor) return { ok: false, error: "invalid amount" };
  const id = newId();
  const expiresAt = Date.now() + clampExpiry(p.expiryMinutes) * 60000;
  const base = { id, botId: flow.id, amountMinor, currency, description: p.description, expiresAt };
  const row = {
    id, botId: flow.id, sessionKey: p.sessionKey || null, contact: p.contact || null, channel: p.channel || "",
    nodeId: p.nodeId || null, amount: amountMinor, currency, description: String(p.description || "").slice(0, 200),
    isTest: !!p.test, expiresAt: new Date(expiresAt),
  };

  if (p.simulated) {
    const url = `${baseUrl()}/payments/simulated/${id}`;
    await store.createPayment({ ...row, provider: "simulator", providerRef: null, url });
    return { ok: true, id, url, amountLabel: amountLabel(amountMinor, currency), simulated: true };
  }

  const provider = p.provider || flow.payments?.provider || "razorpay";
  if (!PROVIDERS.includes(provider)) return { ok: false, error: "unknown payment provider" };
  const creds = getCreds(flow.id, flow.payments, provider);
  if (!payReady(creds, provider)) return { ok: false, error: "payment gateway is not configured for this bot" };
  const adapter = adapters[provider];
  const r = await adapter.createLink(creds, base, {
    successUrl: `${baseUrl()}/payments/thanks`,
    cancelUrl: `${baseUrl()}/payments/thanks?cancelled=1`,
  });
  if (!r.ok) return { ok: false, error: r.error };
  await store.createPayment({ ...row, provider, providerRef: r.ref, url: r.url });
  return { ok: true, id, url: r.url, provider, mode: modeOf(provider === "razorpay" ? creds.keyId : creds.secretKey), amountLabel: amountLabel(amountMinor, currency) };
}

/** Current outcome of a payment: our DB first, then (if still pending) the gateway. */
async function refreshStatus(store, flow, row) {
  if (row.status !== "pending") return toOutcome(row.status);
  if (row.provider === "simulator" || !row.provider_ref) return "pending";
  const creds = getCreds(flow.id, flow.payments, row.provider);
  if (!payReady(creds, row.provider)) return "pending";
  const r = await adapters[row.provider].getStatus(creds, row.provider_ref);
  if (!r.ok || r.status === "pending") return "pending";
  if (r.status === "paid" && r.amountMinor != null && Number(r.amountMinor) !== Number(row.amount)) return "pending"; // amount mismatch — never trust
  const moved = await store.transitionPayment(flow.id, row.id, r.status);
  return moved ? toOutcome(r.status) : toOutcome((await store.getPayment(flow.id, row.id))?.status);
}

/**
 * Hooks the engine calls. `ctx`: { channel, from, simulated }.
 * The engine never touches the database or a gateway itself.
 */
function hooksFor(store, flow, ctx) {
  const sessionKey = `${flow.id}|${ctx.from}`;
  return {
    createPayment: (spec) =>
      createPayment(store, flow, { ...spec, sessionKey, contact: ctx.from, channel: ctx.channel, simulated: !!ctx.simulated }),
    paymentStatus: async (pay) => {
      const row = await store.getPayment(flow.id, pay?.id);
      return row ? refreshStatus(store, flow, row) : "failed";
    },
    cancelPayment: async (pay) => {
      const moved = await store.transitionPayment(flow.id, pay?.id, "cancelled");
      if (moved) return "cancelled";
      const row = await store.getPayment(flow.id, pay?.id);
      return row && row.status === "paid" ? "paid" : "cancelled";
    },
  };
}

/** In-memory hooks for MCP simulate_bot: no DB, no gateway. Send "/paid" or "/fail" while waiting. */
function previewHooks() {
  return {
    createPayment: async (spec) => {
      const cur = String(spec.currency || "INR").toUpperCase();
      const minor = toMinor(spec.amount, cur);
      if (!minor) return { ok: false, error: "invalid amount" };
      const id = "prev_" + crypto.randomBytes(4).toString("hex");
      return { ok: true, id, url: `https://pay.flowbot.test/preview/${id}`, amountLabel: amountLabel(minor, cur), simulated: true };
    },
    paymentStatus: async (_pay, _session, text) => {
      const t = String(text || "").trim().toLowerCase();
      return t === "/paid" ? "paid" : t === "/fail" ? "failed" : "pending";
    },
    cancelPayment: async () => "cancelled",
  };
}

module.exports = {
  PROVIDERS, adapters, hasEncKey, encrypt, decrypt, mask, mergeSettings, clearProvider, getCreds, payReady,
  publicView, toMinor, amountLabel, clampExpiry, createPayment, refreshStatus, hooksFor, previewHooks, toOutcome, baseUrl, safeEq,
};
