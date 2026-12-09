const test = require("node:test");
const assert = require("node:assert/strict");
const { buildVoiceContext } = require("../voice-context");

test("voice transcription context includes business catalog, instructions and session context", () => {
  const context = buildVoiceContext({
    name: "Kirana Store",
    nodes: [
      { type: "ai_reply", config: { context: "Answer in Hinglish", greeting: "Namaste" } },
      { type: "store_catalog", config: { products: [{ name: "Amul Gold Milk", price: 68, specifications: "500 ml" }] } },
      { type: "faq", config: { faqs: [{ question: "Delivery kab hai?", answer: "Same day" }] } },
    ],
  }, { vars: { customerName: "Ravi" }, aiHist: { node1: [{ role: "user", content: "Mujhe Amul Gold chahiye" }] } });
  assert.match(context, /Kirana Store/);
  assert.match(context, /Amul Gold Milk/);
  assert.match(context, /Answer in Hinglish/);
  assert.match(context, /Ravi/);
  assert.match(context, /Mujhe Amul Gold chahiye/);
});

test("voice transcription context excludes credentials and stays bounded", () => {
  const context = buildVoiceContext({ name: "Store", nodes: [{ type: "http_request", config: { context: "Store context", apiKey: "do-not-send" } }] }, { vars: { note: "x".repeat(2000), password: "secret" } });
  assert.ok(context.length <= 900);
  assert.doesNotMatch(context, /do-not-send|secret/);
});
