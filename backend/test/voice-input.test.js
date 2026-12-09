const test = require("node:test");
const assert = require("node:assert/strict");

test("Green API extracts audioMessage file URL", () => {
  const green = require("../green");
  const incoming = green.extractIncoming({
    typeWebhook: "incomingMessageReceived",
    idMessage: "g-audio-1",
    senderData: { chatId: "919876543210@c.us", senderName: "Ravi" },
    messageData: {
      typeMessage: "audioMessage",
      fileMessageData: { downloadUrl: "https://media.example/voice.mp3", mimeType: "audio/mpeg", fileName: "voice.mp3" },
    },
  });
  assert.equal(incoming.type, "audio");
  assert.equal(incoming.audioUrl, "https://media.example/voice.mp3");
  assert.equal(incoming.mimeType, "audio/mpeg");
});

test("Whapi extracts audio media ID for authenticated media download", () => {
  const whapi = require("../whapi");
  const incoming = whapi.extractIncoming({
    messages: [{
      id: "w-audio-1", from_me: false, type: "audio", chat_id: "919876543210",
      audio: { id: "audio-media-123", mime_type: "audio/ogg" },
    }],
  });
  assert.equal(incoming.type, "audio");
  assert.equal(incoming.audioId, "audio-media-123");
});

test("Whinta extracts Meta-shaped audio message", () => {
  const whinta = require("../whinta");
  const incoming = whinta.extractIncoming({
    event: "Message.Received",
    data: { data: { value: {
      contacts: [{ wa_id: "919876543210", profile: { name: "Ravi" } }],
      messages: [{ from: "919876543210", type: "audio", audio: { id: "whinta-audio-1", mime_type: "audio/ogg" } }],
    } } },
  });
  assert.equal(incoming.type, "audio");
  assert.equal(incoming.audioId, "whinta-audio-1");
});
