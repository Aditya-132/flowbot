"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../ai-employee-pdf");

test("PDF indexing retains page boundaries and source wording", () => {
  const source = ["Exact clause: refunds are allowed within 14 days.\nSKU: A-100 | Price: ₹1,299", "Second page: delivery takes 3–5 business days."];
  const index = P.buildPdfIndex(source, { maxChars: 100, overlap: 10 });
  assert.equal(index.manifest.pageCount, 2);
  assert.equal(index.manifest.readablePages, 2);
  assert.ok(index.chunks.some((c) => c.content.includes("Exact clause: refunds are allowed within 14 days.")));
  assert.ok(index.chunks.some((c) => c.content.includes("SKU: A-100 | Price: ₹1,299")));
  assert.ok(index.chunks.some((c) => c.content.includes("[PDF page 2]")));
  assert.equal(index.manifest.preservesSourceText, true);
});

test("blank scanned pages are explicitly reported", () => {
  const index = P.buildPdfIndex(["Readable page", "", "   "]);
  assert.deepEqual(index.manifest.unreadablePages, [2, 3]);
  assert.equal(index.manifest.readablePages, 1);
});

test("bot structure JSON retains flow configuration and strips credentials", () => {
  const json = JSON.parse(P.buildBotStructureJson([
    { id: "employee", type: "ai_employee_pro", config: { tone: "friendly", apiKey: "do-not-send" } },
    { id: "faq", type: "faq", config: { pairs: [{ k: "Hours?", a: "9 to 5" }] } },
  ], "employee"));
  assert.equal(json.schema, "flowbot.canvas.v1");
  assert.equal(json.nodes[0].config.tone, "friendly");
  assert.equal(json.nodes[0].config.apiKey, undefined);
  assert.equal(json.nodes[1].config.pairs[0].a, "9 to 5");
});

test("oversized bot structure remains valid JSON and is explicitly marked truncated", () => {
  const nodes = [{ id: "employee", type: "ai_employee_pro", config: { description: "x".repeat(6000) } }];
  const json = JSON.parse(P.buildBotStructureJson(nodes, "employee", 2000));
  assert.equal(json.truncated, true);
});
