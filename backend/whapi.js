// ============================================================
// Whapi.cloud WhatsApp adapter.
// - extractIncoming(): pull {from, text} out of a Whapi webhook
// - sendText(): reply via POST /messages/text
// WHAPI_API_BASE is overridable so tests can point at a mock server.
// ============================================================

const WHAPI_API_BASE = process.env.WHAPI_API_BASE || "https://gate.whapi.cloud";

function cleanBase(apiUrl) {
  return (apiUrl || WHAPI_API_BASE).replace(/\/+$/, "");
}

function extractText(msg) {
  const buttonTitle = msg?.reply?.buttons_reply?.title;
  const buttonId = msg?.reply?.buttons_reply?.id;
  const buttonSelection = buttonTitle || (String(buttonId || "").match(/clickable_menu_(\d+)/)?.[1] || buttonId) || "";
  return (
    msg?.text?.body ||
    msg?.link_preview?.body ||
    buttonSelection ||
    msg?.reply?.list_reply?.title ||
    msg?.interactive?.button_reply?.title ||
    msg?.interactive?.list_reply?.title ||
    msg?.interactive?.body ||
    msg?.document?.caption ||
    msg?.image?.caption ||
    msg?.video?.caption ||
    ""
  );
}

/** Extract the first inbound message from a Whapi webhook payload. */
function extractIncoming(body) {
  const msg = (body?.messages || []).find((m) => !m.from_me);
  if (!msg) return null;
  const from = msg.chat_id || msg.from || "";
  if (!from) return null;
  const audio = msg.audio || msg.voice || null;
  const audioUrl = audio?.link || audio?.url || audio?.download_url || audio?.downloadUrl || "";
  if (audio) return { from, text: "", id: msg.id, name: msg.from_name, type: "audio", audioUrl, audioId: audio.id || msg.id, mimeType: audio.mime_type || audio.mimeType || "audio/ogg" };
  const image = msg.image || null;
  if (image) {
    const caption = String(image.caption || "");
    return { from, text: caption, id: msg.id, name: msg.from_name, type: "image", caption,
      imageUrl: image.link || image.url || image.download_url || image.downloadUrl || "",
      imageId: image.id || msg.id, mimeType: image.mime_type || image.mimeType || "image/jpeg" };
  }
  return { from, text: extractText(msg), id: msg.id, name: msg.from_name, type: "text" };
}

/** Send a plain text message via Whapi.cloud. */
async function sendInteractiveMenu(creds, to, menu) {
  const options = (menu.options || []).filter((x) => String(x).trim());
  if (!options.length || options.length > 3 || options.some((x) => String(x).length > 20)) {
    return sendText(creds, to, `${menu.prompt}\n\n${(menu.options || []).map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReply with a number.`);
  }
  const url = `${cleanBase(creds.apiUrl)}/messages/interactive`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      type: "button",
      body: { text: String(menu.prompt || "Choose an option").slice(0, 1024) },
      action: { buttons: options.map((title, i) => ({ type: "quick_reply", title, id: `clickable_menu_${i + 1}` })) },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Whapi interactive ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

async function sendText(creds, to, text) {
  const url = `${cleanBase(creds.apiUrl)}/messages/text`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ to, body: text }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Whapi ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

module.exports = { extractIncoming, sendText, sendInteractiveMenu, WHAPI_API_BASE };
