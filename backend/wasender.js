// ============================================================
// WasenderAPI (wasenderapi.com) WhatsApp adapter.
// - extractIncoming(): pull {from, text} out of a "messages.upsert"/"messages.received" webhook,
//   or out of a "poll.results" vote (see parseMenuPoll below) so Clickable Menu stays tappable.
// - sendText(): reply via POST /api/send-message  { to, text } or { to, poll } for a menu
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

// WasenderAPI has no button/list message type, but it does have WhatsApp Polls
// (POST /api/send-message with a `poll` object) and a dedicated "poll.results" webhook
// fired when someone votes — that's the closest thing to a tappable Clickable Menu here.
// A poll only fits 2-12 options with short text; anything outside that falls back to
// the same plain numbered-list text the other buttonless providers (Whinta/Whapi) use.
const POLL_MIN_OPTIONS = 2, POLL_MAX_OPTIONS = 12, POLL_OPTION_MAX_LEN = 100;
function parseMenuPoll(text) {
  const raw = String(text || "");
  if (!raw.startsWith("\u2063MENU:")) return null;
  try {
    const menu = JSON.parse(raw.slice("\u2063MENU:".length));
    const options = (menu.options || []).map(String).filter(Boolean);
    const question = String(menu.prompt || "Choose an option").trim();
    if (!question || options.length < POLL_MIN_OPTIONS || options.length > POLL_MAX_OPTIONS) return null;
    if (options.some((o) => o.length > POLL_OPTION_MAX_LEN)) return null;
    return { question: question.slice(0, 255), options };
  } catch { return null; }
}
// Plain-text fallback for a menu marker that doesn't fit a poll (too few/many options, or
// an option too long) — same "<prompt>\n\n1. A\n2. B\n\nReply with a number." shape as before.
function readableMenuFallback(text) {
  const raw = String(text || "");
  if (!raw.startsWith("\u2063MENU:")) return raw;
  try {
    const menu = JSON.parse(raw.slice("\u2063MENU:".length));
    const options = (menu.options || []).map(String);
    return `${String(menu.prompt || "Choose an option")}\n\n${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}\n\nReply with a number.`;
  } catch { return raw.replace(/^\u2063/, ""); }
}

/** Send a WhatsApp message via WasenderAPI — as a poll when a Clickable Menu fits one. */
async function sendText(creds, to, text) {
  const url = `${cleanBase(creds.apiUrl)}/send-message`;
  const recipient = /^\+/.test(String(to)) ? String(to) : "+" + digitsOnly(to);
  const poll = parseMenuPoll(text);
  const body = poll
    ? { to: recipient, poll: { question: poll.question, options: poll.options, multiSelect: false } }
    : { to: recipient, text: readableMenuFallback(text) };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`WasenderAPI ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

/** Extract the first genuinely-inbound message, or poll-vote reply, from a WasenderAPI webhook. */
function extractIncoming(body) {
  const b = body || {};
  const event = String(b.event || "");
  // A vote on a poll we sent (key.fromMe) is this provider's equivalent of a tapped button —
  // treat the chosen option's name as the customer's reply text.
  if (/^poll\.results?$/i.test(event)) {
    const key = b?.data?.key;
    if (!key || key.fromMe !== true) return null;
    const from = digitsOnly(key.remoteJid);
    if (!from) return null;
    const results = Array.isArray(b?.data?.pollResult) ? b.data.pollResult : [];
    const picked = results.find((r) => Array.isArray(r?.voters) && r.voters.length);
    if (!picked?.name) return null;
    return { from, text: String(picked.name), type: "text" };
  }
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
  // WasenderAPI relays the Baileys message object. A photo is imageMessage; whether a
  // fetchable URL comes with it depends on the plan, so the Image Reader block reports
  // "could not read" rather than pretending when only the encrypted path is present.
  const image = msg.imageMessage || msg.message?.imageMessage || null;
  if (image) {
    const caption = String(image.caption || msg.messageBody || "");
    return { from, text: caption, type: "image", caption,
      imageUrl: String(image.url || image.directPath || image.mediaUrl || msg.mediaUrl || ""),
      mimeType: String(image.mimetype || image.mimeType || "image/jpeg") };
  }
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

module.exports = { extractIncoming, sendText, verifySignature, readableMenuFallback, parseMenuPoll, WASENDER_API_BASE };
