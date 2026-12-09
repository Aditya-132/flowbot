const test = require("node:test");
const assert = require("node:assert/strict");
const meta = require("../meta");

test("Meta WhatsApp audio webhook is extracted as a voice note", () => {
  const value = {
    contacts: [{ wa_id: "919876543210", profile: { name: "Ravi" } }],
    messages: [{
      from: "919876543210",
      id: "audio-message-1",
      type: "audio",
      audio: { id: "media-123", mime_type: "audio/ogg" },
    }],
  };
  assert.deepEqual(meta.extractIncoming({ entry: [{ changes: [{ value }] }] }), {
    from: "919876543210",
    text: "",
    id: "audio-message-1",
    name: "Ravi",
    type: "audio",
    audioId: "media-123",
    mimeType: "audio/ogg",
  });
});

test("Meta text webhook remains a normal text message", () => {
  const value = {
    contacts: [{ wa_id: "919876543210", profile: { name: "Ravi" } }],
    messages: [{ from: "919876543210", id: "text-1", type: "text", text: { body: "Hello" } }],
  };
  const incoming = meta.extractIncoming({ entry: [{ changes: [{ value }] }] });
  assert.equal(incoming.text, "Hello");
  assert.equal(incoming.type, "text");
});
