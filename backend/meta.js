// ============================================================
// Meta WhatsApp Cloud API adapter.
// - extractIncoming(): pull {from, text} out of a webhook payload
// - sendText(): reply via Graph API POST /<PHONE_NUMBER_ID>/messages
// GRAPH_API_BASE is overridable so tests can point at a mock server.
// ============================================================

const GRAPH_API_BASE = process.env.GRAPH_API_BASE || "https://graph.facebook.com/v23.0";

/** Extract the first incoming message from a Cloud API webhook payload. */
function extractIncoming(body) {
  const value = body?.entry?.[0]?.changes?.[0]?.value;
  const msg = value?.messages?.[0];
  if (!msg) return null; // status updates (sent/delivered/read) also arrive here — ignore
  const text =
    msg.text?.body ??
    msg.interactive?.button_reply?.title ??
    msg.interactive?.list_reply?.title ??
    msg.button?.text ??
    "";
  const name = value?.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name ?? value?.contacts?.[0]?.profile?.name;
  return { from: msg.from, text, id: msg.id, name };
}

// Convert the dedicated Clickable Menu marker into Meta-native interactive UI.
// Meta supports up to 3 reply buttons, or up to 10 rows in an interactive list.
// Row titles are limited to 24 characters; list button labels to 20 characters.
function parseReplyButtons(text) {
  const raw = String(text || "");
  if (raw.startsWith("\u2063MENU:")) {
    try {
      const menu = JSON.parse(raw.slice("\u2063MENU:".length));
      const options = (menu.options || []).map((x) => String(x).trim()).filter(Boolean);
      const body = String(menu.prompt || "Choose an option").trim();
      if (!options.length || options.length > 10 || !body || body.length > 1024) return null;
      if (options.length <= 3 && options.every((o) => o.length <= 20)) {
        return {
          type: "button", body,
          buttons: options.map((title, i) => ({ type: "reply", reply: { id: `clickable_menu_${i + 1}`, title } })),
        };
      }
      // A list row title must fit Meta's 24-character limit. Do not silently
      // truncate labels because that can make two choices indistinguishable.
      if (options.some((o) => o.length > 24)) return null;
      return {
        type: "list", body, button: "Choose an option",
        sections: [{ title: "Options", rows: options.map((title, i) => ({ id: `clickable_menu_${i + 1}`, title })) }],
      };
    } catch { return null; }
  }
  // Backwards compatibility for older exported flows that used the original marker.
  if (!raw.startsWith("\u2063")) return null;
  const cleanText = raw.slice(1);
  const m = /^([\s\S]*?)\n+((?:\s*\d+\.\s.+\n?)+)\s*Reply with a number\.?\s*$/i.exec(cleanText);
  if (!m) return null;
  const options = m[2].split(/\n/).map((line) => line.replace(/^\s*\d+\.\s*/, "").trim()).filter(Boolean);
  if (options.length < 1 || options.length > 3 || options.some((o) => o.length > 20)) return null;
  const body = m[1].trim();
  if (!body || body.length > 1024) return null;
  return { type: "button", body, buttons: options.map((title, i) => ({ type: "reply", reply: { id: `clickable_menu_${i + 1}`, title } })) };
}

function readableMenuFallback(text) {
  const raw = String(text || "");
  if (!raw.startsWith("\u2063MENU:")) return raw;
  try {
    const menu = JSON.parse(raw.slice("\u2063MENU:".length));
    const options = (menu.options || []).map((x) => String(x));
    return `${String(menu.prompt || "Choose an option")}\n\n${options.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReply with a number.`;
  } catch { return raw.replace(/^\u2063/, ""); }
}

/** Send text, or native tappable reply buttons when a Clickable Menu fits. */
async function sendText(creds, to, text) {
  const url = `${GRAPH_API_BASE}/${creds.phoneNumberId}/messages`;
  const menu = parseReplyButtons(text);
  const messageText = readableMenuFallback(text);
  const payload = menu ? {
    messaging_product: "whatsapp", to, type: "interactive",
    interactive: menu.type === "list" ? {
      type: "list", body: { text: menu.body },
      action: { button: menu.button, sections: menu.sections },
    } : {
      type: "button", body: { text: menu.body }, action: { buttons: menu.buttons },
    },
  } : {
    messaging_product: "whatsapp", to, type: "text",
      text: { body: messageText },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Graph API ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

/** Send an image / video / document / audio by URL via the Graph API. */
async function sendMedia(creds, to, spec) {
  const type = ["image", "video", "document", "audio"].includes(spec.mediaType) ? spec.mediaType : "document";
  const media = { link: spec.url };
  if (spec.caption && type !== "audio") media.caption = spec.caption; // audio has no caption field
  const url = `${GRAPH_API_BASE}/${creds.phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type, [type]: media }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Graph API ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

module.exports = { extractIncoming, sendText, sendMedia, parseReplyButtons, readableMenuFallback, GRAPH_API_BASE };
