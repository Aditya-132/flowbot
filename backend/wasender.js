// ============================================================
// WasenderAPI (wasenderapi.com) WhatsApp adapter.
// - extractIncoming(): pull {from, text} out of a "messages.upsert"/"messages.received" webhook
// - sendText(): reply via POST /api/send-message  { to, text }
// - verifySignature(): optional X-Webhook-Signature check against a stored Webhook Secret
// WASENDER_API_BASE is overridable so tests can point at a mock server.
// Payload shapes confirmed against https://wasenderapi.com/api-docs (messages + webhooks sections):
// send-message takes {to, text} and auths with "Authorization: Bearer <session API key>";
// webhooks send {event, data:{messages: <object|array>}} where each message has
// key.fromMe, key.cleanedSenderPn and a plain-text messageBody field.
// ============================================================
const crypto = require("crypto");

const WASENDER_API_BASE = process.env.WASENDER_API_BASE || "https://www.wasenderapi.com/api";

function cleanBase(apiUrl) {
  return (apiUrl || WASENDER_API_BASE).replace(/\/+$/, "");
}

function digitsOnly(s) {
  return String(s || "").replace(/[^\d]/g, "");
}

// FlowBot renders a menu as "<prompt>\n\n1. A\n2. B\n\nReply with a number." — WasenderAPI's
// documented endpoints only cover plain text (no button/list message type), so unlike Meta/Whinta
// there is no native tappable menu here; the marker is rendered down to that same numbered list.
function readableMenuFallback(text) {
  const raw = String(text || "");
  if (!raw.startsWith("\u2063MENU:")) return raw;
  try {
    const menu = JSON.parse(raw.slice("\u2063MENU:".length));
    const options = (menu.options || []).map(String);
    return `${String(menu.prompt || "Choose an option")}\n\n${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}\n\nReply with a number.`;
  } catch { return raw.replace(/^\u2063/, ""); }
}

/** Send a plain-text WhatsApp message via WasenderAPI. */
async function sendText(creds, to, text) {
  const url = `${cleanBase(creds.apiUrl)}/send-message`;
  const recipient = /^\+/.test(String(to)) ? String(to) : "+" + digitsOnly(to);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ to: recipient, text: readableMenuFallback(text) }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`WasenderAPI ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

/** Extract the first genuinely-inbound message from a WasenderAPI webhook payload. */
function extractIncoming(body) {
  const b = body || {};
  const event = String(b.event || "");
  // Only new-message events carry a message to reply to; ignore status/ack/update events.
  if (!/^messages\.(upsert|received)$/i.test(event)) return null;
  const raw = b?.data?.messages;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  // key.fromMe marks our own outbound echo — never reply to that, or the bot loops on itself.
  const msg = list.find((m) => m && m.key && m.key.fromMe !== true);
  if (!msg) return null;
  const from = digitsOnly(msg.key.cleanedSenderPn) || digitsOnly(msg.key.senderPn) || digitsOnly(msg.key.remoteJid);
  if (!from) return null;
  const text = msg.messageBody ?? msg.message?.conversation ?? "";
  return { from, text: String(text || ""), type: "text" };
}

/**
 * WasenderAPI's webhook signature is a shared-secret match on X-Webhook-Signature,
 * not a computed HMAC — generating a Webhook Secret is optional on their side, so this
 * verification only runs (and only matters) when the FlowBot user has configured one.
 */
function verifySignature(headerValue, secret) {
  if (!secret) return true;
  const provided = Buffer.from(String(headerValue || ""));
  const expected = Buffer.from(String(secret));
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

module.exports = { extractIncoming, sendText, verifySignature, readableMenuFallback, WASENDER_API_BASE };
