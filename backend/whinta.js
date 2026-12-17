// ============================================================
// Whinta (app.whinta.com) WhatsApp adapter.
// - extractIncoming(): pull {from, text} out of a Whinta "Message.Received" webhook
// - sendText(): reply via POST /api/send  { phone, message }
// WHINTA_API_BASE is overridable so tests can point at a mock server.
// Whinta's webhook shape varies a little by version, so extraction digs through
// the shapes we've seen and ignores our own outbound / status events.
// ============================================================

const WHINTA_API_BASE = process.env.WHINTA_API_BASE || "https://app.whinta.com/api";

function cleanBase(apiUrl) {
  return (apiUrl || WHINTA_API_BASE).replace(/\/+$/, "");
}

function firstString(...vals) {
  for (const v of vals) if (typeof v === "string" && v.trim()) return v;
  return "";
}

function digText(o) {
  if (!o || typeof o !== "object") return "";
  return firstString(
    o.text?.body,
    o.message?.text?.body,
    o.message?.text,
    o.message?.body,
    typeof o.text === "string" ? o.text : "",
    o.body,
    o.caption,
    o.reply?.title,
    o.button?.text,
    o.interactive?.button_reply?.title,
    o.interactive?.list_reply?.title,
    o.interactive?.title
  );
}

function digPhone(o) {
  if (!o || typeof o !== "object") return "";
  return firstString(
    o.from,
    o.phone,
    o.wa_id,
    o.sender,
    o.mobile,
    o.phone_number,
    o.contact?.phone,
    o.contact?.wa_id,
    o.contact?.phone_number,
    o.contact?.mobile,
    o.sender?.phone,
    o.sender?.wa_id
  );
}

/** Extract the first inbound message from a Whinta webhook payload. */
function extractIncoming(body) {
  const b = body || {};
  const event = String(b.event || b.type || b.event_type || b.eventType || "");
  // ignore outbound echoes, delivery/read receipts, contact/group events
  if (/sent|status|delivered|read|deliver|update|created|deleted/i.test(event)) return null;

  // Whinta wraps a Meta Cloud API "value" object (contacts[] + messages[]),
  // nested as data.data.value. Handle that shape first.
  const value =
    b?.data?.data?.value || b?.data?.value || b?.value ||
    b?.entry?.[0]?.changes?.[0]?.value || null;
  if (value && Array.isArray(value.messages) && value.messages.length) {
    // only handle a genuine inbound — never fall back to our own outbound echo,
    // or the bot would reply to itself in a loop
    const msg = value.messages.find((m) => !m.from_me);
    if (!msg) return null;
    const from = msg.from || msg.wa_id || value.contacts?.[0]?.wa_id || digPhone(msg);
    // a tapped reply button comes back as interactive.button_reply / button.text
    const text =
      msg.text?.body ||
      msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title ||
      msg.button?.text ||
      (typeof msg.text === "string" ? msg.text : "") ||
      digText(msg) || "";
    const name = value.contacts?.find((c) => c.wa_id === from)?.profile?.name ?? value.contacts?.[0]?.profile?.name;
    const audio = msg.audio || msg.voice || null;
    if (from && audio) return { from: String(from).replace(/^whatsapp:/i, ""), text: "", name, type: "audio", audioId: audio.id || "", audioUrl: audio.url || audio.link || audio.download_url || "", mimeType: audio.mime_type || "audio/ogg" };
    const picture = msg.image || null;
    if (from && picture) {
      const caption = String(picture.caption || "");
      return { from: String(from).replace(/^whatsapp:/i, ""), text: caption, name, type: "image", caption,
        imageId: picture.id || "", imageUrl: picture.url || picture.link || picture.download_url || "",
        mimeType: picture.mime_type || "image/jpeg" };
    }
    if (from) return { from: String(from).replace(/^whatsapp:/i, ""), text: String(text), name, type: "text" };
  }

  // generic fallback for other/simpler shapes
  const nests = [b, b.data, b.payload, b.message, b.data?.message, b.data?.data, b.entry?.[0], b.messages?.[0]].filter(Boolean);
  let text = "";
  let from = "";
  for (const n of nests) {
    if (!text) text = digText(n);
    if (!from) from = digPhone(n);
  }
  if (!from) from = digPhone(b.data?.contact) || digPhone(b.contact);

  if (!from) return null;
  const message = b.message || b.data?.message || b.data?.data?.message || {};
  const audio = message.audio || message.voice || b.audio || b.data?.audio;
  if (audio) return { from: String(from).replace(/^whatsapp:/i, ""), text: "", type: "audio", audioId: audio.id || "", audioUrl: audio.url || audio.link || audio.download_url || "", mimeType: audio.mime_type || "audio/ogg" };
  const picture = message.image || b.image || b.data?.image;
  if (picture) {
    const caption = String(picture.caption || "");
    return { from: String(from).replace(/^whatsapp:/i, ""), text: caption, type: "image", caption,
      imageId: picture.id || "", imageUrl: picture.url || picture.link || picture.download_url || "",
      mimeType: picture.mime_type || "image/jpeg" };
  }
  return { from: String(from).replace(/^whatsapp:/i, ""), text: String(text || ""), type: "text" };
}

// FlowBot renders a menu as "<prompt>\n\n1. A\n2. B\n\nReply with a number."
// WhatsApp reply buttons allow at most 3 short (<=20 char) options — when a menu
// fits, send it as tappable buttons instead of a numbered list. The tapped
// button's title comes back as the reply, which the menu matches by option text.
function parseMenuButtons(text) {
  const raw = String(text || "");
  if (raw.startsWith("\u2063MENU:")) {
    try {
      const menu = JSON.parse(raw.slice("\u2063MENU:".length));
      const options = (menu.options || []).map(String);
      if (!options.length || options.length > 3 || options.some((o) => o.length > 20)) return null;
      return { prompt: String(menu.prompt || "Choose an option"), buttons: options.map((title, i) => ({ id: `clickable_menu_${i + 1}`, title })) };
    } catch { return null; }
  }
  if (!raw.startsWith("\u2063")) return null;
  const cleanText = raw.slice(1);
  const m = /^([\s\S]*?)\n+((?:\s*\d+\.\s.+\n?)+)\s*Reply with a number\.?\s*$/i.exec(cleanText);
  if (!m) return null;
  const prompt = m[1].trim();
  const options = m[2]
    .split(/\n/)
    .map((l) => l.replace(/^\s*\d+\.\s*/, "").trim())
    .filter(Boolean);
  if (options.length < 1 || options.length > 3) return null;
  if (options.some((o) => o.length > 20)) return null; // WhatsApp button title cap
  return { prompt, buttons: options.map((o, i) => ({ id: `opt_${i + 1}`, title: o })) };
}

/** Send a WhatsApp message via Whinta — as reply buttons if it's a small menu. */
async function sendText(creds, to, text) {
  const url = `${cleanBase(creds.apiUrl)}/send`;
  // Whinta expects an E.164 phone; wa_id comes through as bare digits.
  const phone = /^\+/.test(String(to)) ? String(to) : "+" + String(to).replace(/[^\d]/g, "");
  const menu = parseMenuButtons(text);
  const payload = menu
    ? { phone, message: menu.prompt, buttons: menu.buttons }
    : { phone, message: text };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Whinta ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

module.exports = { extractIncoming, sendText, WHINTA_API_BASE, digText, digPhone, parseMenuButtons };
