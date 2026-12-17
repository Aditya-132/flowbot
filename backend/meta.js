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
  if (msg.type === "audio" && msg.audio?.id) {
    return { from: msg.from, text: "", id: msg.id, name, type: "audio", audioId: msg.audio.id, mimeType: msg.audio.mime_type || "audio/ogg" };
  }
  // A photo arrives as a media id too; the caption travels with it so the Image Reader
  // block can use "here is my prescription" alongside the picture.
  if (msg.type === "image" && msg.image?.id) {
    return { from: msg.from, text: msg.image.caption || "", id: msg.id, name, type: "image",
      imageId: msg.image.id, mimeType: msg.image.mime_type || "image/jpeg", caption: msg.image.caption || "" };
  }
  return { from: msg.from, text, id: msg.id, name, type: msg.type || "text" };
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

/**
 * Download a WhatsApp Cloud API audio attachment and transcribe it with Sarvam Saaras.
 * Requires SARVAM_API_KEY on the backend; audio is processed in memory and never persisted.
 */
async function transcribeBuffer(audio, mimeType = "audio/ogg", prompt = "") {
  const apiKey = String(process.env.SARVAM_API_KEY || "").trim();
  if (!apiKey) throw new Error("Voice transcription is not configured (missing SARVAM_API_KEY).");

  if (!Buffer.isBuffer(audio) || !audio.length) throw new Error("The voice note was empty.");
  if (audio.length > 24 * 1024 * 1024) throw new Error("This voice note is too large to transcribe.");

  mimeType = String(mimeType || "audio/ogg").split(";")[0].trim().toLowerCase();
  const extension = ({ "audio/ogg": "ogg", "audio/opus": "opus", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/amr": "amr", "audio/wav": "wav", "audio/webm": "webm" })[mimeType] || "ogg";
  const form = new FormData();
  form.append("file", new Blob([audio], { type: mimeType }), `voice-note.${extension}`);
  form.append("model", "saaras:v4");
  form.append("mode", "codemix");
  // Code-mixed output preserves English terms while transcribing Indic speech.
  // REST accepts up to 30 seconds; longer clips need the asynchronous Batch API.

  const transcriptionRes = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: { "api-subscription-key": apiKey },
    body: form,
  });
  const result = await transcriptionRes.json().catch(() => ({}));
  if (!transcriptionRes.ok) {
    const detail = String(result.error?.message || result.message || transcriptionRes.statusText).slice(0, 250);
    throw new Error(`Sarvam transcription failed: ${detail}`);
  }
  const transcript = String(result.transcript || "").trim();
  if (!transcript) throw new Error("Sarvam could not recognize speech in this voice note.");
  return transcript.slice(0, 4000);
}


/**
 * Download a media item the customer sent. Cloud API hands out an id, not a URL, and
 * the URL it then gives is itself token-protected — both steps need the access token.
 */
async function downloadMedia(creds, mediaId) {
  const metadataRes = await fetch(`${GRAPH_API_BASE}/${encodeURIComponent(mediaId)}`, {
    headers: { Authorization: `Bearer ${creds.accessToken}` },
  });
  if (!metadataRes.ok) throw new Error(`WhatsApp media lookup failed (${metadataRes.status}).`);
  const metadata = await metadataRes.json();
  if (!metadata.url) throw new Error("WhatsApp did not return a media download URL.");
  const fileRes = await fetch(metadata.url, { headers: { Authorization: `Bearer ${creds.accessToken}` } });
  if (!fileRes.ok) throw new Error(`WhatsApp media download failed (${fileRes.status}).`);
  return { buffer: Buffer.from(await fileRes.arrayBuffer()), contentType: metadata.mime_type || fileRes.headers.get("content-type") || "" };
}

async function transcribeAudio(creds, mediaId, prompt = "") {
  const metadataRes = await fetch(`${GRAPH_API_BASE}/${encodeURIComponent(mediaId)}`, {
    headers: { Authorization: `Bearer ${creds.accessToken}` },
  });
  if (!metadataRes.ok) throw new Error(`WhatsApp media lookup failed (${metadataRes.status}).`);
  const metadata = await metadataRes.json();
  if (!metadata.url) throw new Error("WhatsApp did not return an audio download URL.");
  const audioRes = await fetch(metadata.url, { headers: { Authorization: `Bearer ${creds.accessToken}` } });
  if (!audioRes.ok) throw new Error(`WhatsApp audio download failed (${audioRes.status}).`);
  return transcribeBuffer(Buffer.from(await audioRes.arrayBuffer()), metadata.mime_type || "audio/ogg", prompt);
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

module.exports = {
  downloadMedia, extractIncoming, transcribeAudio, transcribeBuffer, sendText, sendMedia, parseReplyButtons, readableMenuFallback, GRAPH_API_BASE };
