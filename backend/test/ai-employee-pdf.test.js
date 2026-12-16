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

test("PDF index extracts exact business facts with page-level source evidence", () => {
  const index = P.buildPdfIndex([
    "Premium Plan\nSKU: PLAN-42\nPrice: ₹1,299\nContact: sales@example.com",
    "Renewal date: 2026-12-31\nCall +91 98765 43210",
  ]);
  assert.ok(index.facts.some((fact) => fact.type === "price" && fact.value === "₹1,299" && fact.page === 1));
  assert.ok(index.facts.some((fact) => fact.type === "identifier" && fact.value.includes("PLAN-42")));
  assert.ok(index.facts.some((fact) => fact.type === "email" && fact.value === "sales@example.com"));
  assert.ok(index.facts.some((fact) => fact.type === "date" && fact.page === 2));
  const relevant = P.scoreDocumentFacts(index.facts, "What is the price of PLAN-42?");
  assert.ok(relevant.some((fact) => fact.type === "price"));
  assert.ok(P.formatDocumentFacts(relevant).includes("PDF page 1"));
  assert.ok(index.manifest.factCount >= 4);
});

test("table rows preserve cells and continue across a page break", () => {
  const index = P.buildPdfIndex([
    "Pricing\nProduct\tPlan\tPrice\nBasic\tMonthly\t₹499\nPro\tMonthly\t₹999\nEnterprise\tAnnual\t₹9,999",
    "Enterprise\tAnnual\t₹9,999\nCustom support\tIncluded\tYes\nPriority SLA\tIncluded\tYes\nNotes: prices exclude tax",
  ]);
  assert.equal(index.tables.length, 1);
  assert.equal(index.tables[0].continuedAcrossPages, true);
  assert.equal(index.tables[0].startPage, 1);
  assert.equal(index.tables[0].endPage, 2);
  assert.ok(index.tables[0].sourceText.includes("[PDF page 2] Enterprise | Annual | ₹9,999"));
  const context = P.formatTableContext(index.tables, "Enterprise annual price");
  assert.ok(context.includes("pages 1-2"));
  assert.ok(context.includes("₹9,999"));
});

test("raw extracted page text keeps tabs, spacing and line breaks", () => {
  const source = "Heading  with  double spaces\\nColumn A\\tColumn B\\n  Indented source line  ";
  const index = P.buildPdfIndex([source]);
  assert.equal(index.manifest.sourcePages[0], source);
  assert.ok(index.manifest.sourcePages[0].includes("Column A\\tColumn B"));
  assert.ok(index.manifest.sourcePages[0].includes("  Indented source line  "));
  assert.equal(index.manifest.sourceTextCharacters, source.length);
});
