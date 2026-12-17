// ============================================================
// Green API WhatsApp adapter.
// - extractIncoming(): pull {from, text} out of a Green API webhook
// - sendText(): reply via sendMessage
// GREEN_API_BASE is overridable so tests can point at a mock server.
// ============================================================

const GREEN_API_BASE = process.env.GREEN_API_BASE || "https://api.green-api.com";

function cleanBase(apiUrl) {
  return (apiUrl || GREEN_API_BASE).replace(/\/+$/, "");
}

function normalizeChatId(chatId) {
  if (!chatId) return "";
  return chatId.includes("@") ? chatId : `${chatId}@c.us`;
}

/** Extract the first incoming text-ish message from a Green API webhook payload. */
function extractIncoming(body) {
  if (body?.typeWebhook !== "incomingMessageReceived") return null;
  const messageData = body.messageData || {};
  const buttonReply = messageData.interactiveButtonsReply || messageData.interactiveButtonReply || messageData.buttonsResponseMessageData || messageData.templateButtonReplyMessage || {};
  const buttonText = buttonReply.selectedDisplayText || buttonReply.selectedButtonText || buttonReply.buttonText;
  const buttonId = buttonReply.selectedId || buttonReply.selectedButtonId || buttonReply.buttonId;
  const buttonSelection = buttonText || (String(buttonId || "").match(/clickable_menu_(\d+)/)?.[1] || buttonId) || "";
  const audio = messageData.audioMessageData || messageData.voiceMessageData || messageData.fileMessageData || {};
  const audioUrl = audio.downloadUrl || audio.url || audio.directPath || "";
  const isAudio = !!audioUrl && (/audio|voice|opus/i.test(String(audio.mimeType || audio.mime_type || audio.fileName || "")) || /audioMessage|voiceMessage/i.test(String(messageData.typeMessage || "")) || !!messageData.audioMessageData || !!messageData.voiceMessageData);
  const text =
    messageData.textMessageData?.textMessage ||
    messageData.extendedTextMessageData?.text ||
    buttonSelection ||
    messageData.quotedMessage?.textMessage ||
    "";
  const from = body.senderData?.chatId || body.senderData?.sender || "";
  if (!from) return null;
  if (isAudio) return { from, text: "", id: body.idMessage, name: body.senderData?.senderName || body.senderData?.chatName, type: "audio", audioUrl, mimeType: audio.mimeType || audio.mime_type || "audio/ogg" };
  const picture = messageData.imageMessageData || messageData.fileMessageData || {};
  const pictureUrl = picture.downloadUrl || picture.url || "";
  const pictureMime = String(picture.mimeType || picture.mime_type || "");
  // fileMessageData carries every attachment, so a PDF must not be mistaken for a photo.
  const isImage = !!pictureUrl && (/^image\//i.test(pictureMime) ||
    !!messageData.imageMessageData || /imageMessage/i.test(String(messageData.typeMessage || "")));
  if (isImage) {
    const caption = String(picture.caption || "");
    return { from, text: caption, id: body.idMessage, name: body.senderData?.senderName || body.senderData?.chatName,
      type: "image", imageUrl: pictureUrl, mimeType: pictureMime || "image/jpeg", caption };
  }
  return { from, text, id: body.idMessage, name: body.senderData?.senderName || body.senderData?.chatName, type: "text" };
}

/** Send a native WhatsApp reply-button menu via Green API. */
async function sendInteractiveMenu(creds, chatId, menu) {
  const options = (menu.options || []).filter((x) => String(x).trim());
  if (!options.length || options.length > 3 || options.some((x) => String(x).length > 25)) {
    return sendText(creds, chatId, `${menu.prompt}\n\n${(menu.options || []).map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReply with a number.`);
  }
  const url = `${cleanBase(creds.apiUrl)}/waInstance${creds.idInstance}/sendInteractiveButtonsReply/${creds.apiTokenInstance}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chatId: normalizeChatId(chatId),
      body: String(menu.prompt || "Choose an option").slice(0, 20000),
      buttons: options.map((buttonText, i) => ({ buttonId: `clickable_menu_${i + 1}`, buttonText })),
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Green API interactive ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

/** Send a plain text message via Green API sendMessage. */
async function sendText(creds, chatId, text) {
  const idInstance = creds.idInstance;
  const apiTokenInstance = creds.apiTokenInstance;
  const url = `${cleanBase(creds.apiUrl)}/waInstance${idInstance}/sendMessage/${apiTokenInstance}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chatId: normalizeChatId(chatId),
      message: text,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Green API ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

module.exports = { extractIncoming, sendText, sendInteractiveMenu, GREEN_API_BASE };
