"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getStructuredAiEmployeeKnowledge,
  normalizeAiEmployeeSearchTerms,
} = require("../ai-employee-knowledge");

const nodes = [
  { id: "employee-1", type: "ai_employee", config: {} },
  { id: "loc", type: "location", config: { title: "Clinic", address: "2nd Floor, Crownwood Road", mapsUrl: "https://maps.example" } },
  { id: "catalog", type: "catalog", config: { title: "Treatments", items: [{ name: "Microneedling", price: "R350" }, { name: "Carbon Laser", price: "R500" }] } },
  { id: "faq", type: "faq", config: { pairs: [{ k: "current offers", a: "Ask us about the current seasonal promotion." }] } },
];

test("normalizes common misspellings and offer synonyms", () => {
  assert.ok(normalizeAiEmployeeSearchTerms("tell me your adress").includes("address"));
  assert.ok(normalizeAiEmployeeSearchTerms("current promotions").includes("offer"));
});

test("retrieves location from structured flow blocks despite address typo", () => {
  const result = getStructuredAiEmployeeKnowledge(nodes, "employee-1", "tell me your adress");
  assert.ok(result.some((entry) => entry.includes("Crownwood Road")));
});

test("retrieves all configured treatments and prices from catalog blocks", () => {
  const result = getStructuredAiEmployeeKnowledge(nodes, "employee-1", "tell me all treatments you have");
  assert.ok(result.some((entry) => entry.includes("Microneedling") && entry.includes("R350")));
  assert.ok(result.some((entry) => entry.includes("Carbon Laser") && entry.includes("R500")));
});

test("retrieves configured promotion FAQ without a web search", () => {
  const result = getStructuredAiEmployeeKnowledge(nodes, "employee-1", "what current offers are available");
  assert.ok(result.some((entry) => entry.includes("seasonal promotion")));
});

test("retrieves both named treatments for a comparison", () => {
  const result = getStructuredAiEmployeeKnowledge(nodes, "employee-1", "what is the difference between Microneedling and Carbon Laser");
  assert.ok(result.some((entry) => entry.includes("Microneedling")));
  assert.ok(result.some((entry) => entry.includes("Carbon Laser")));
});

test("retrieves structured business knowledge for the Sarvam AI Employee block", () => {
  const sarvamNodes = nodes.map((node) => node.id === "employee-1" ? { ...node, type: "ai_employee_sarvam" } : node);
  const result = getStructuredAiEmployeeKnowledge(sarvamNodes, "employee-1", "tell me your address");
  assert.ok(result.some((entry) => entry.includes("Crownwood Road")));
});

test("matches node IDs consistently when the stored ID is not a string", () => {
  const numericNodes = [
    { id: 42, type: "ai_employee_sarvam", config: {} },
    { id: "loc", type: "location", config: { title: "Clinic", address: "42 Main Street" } },
  ];
  const result = getStructuredAiEmployeeKnowledge(numericNodes, "42", "what is your address");
  assert.ok(result.some((entry) => entry.includes("42 Main Street")));
});

test("does not expose another AI Employee node's knowledge", () => {
  assert.deepEqual(getStructuredAiEmployeeKnowledge(nodes, "not-this-node", "address"), []);
});

test("keeps large catalogue retrieval within a compact prompt budget", () => {
  const manyItems = Array.from({ length: 120 }, (_, index) => ({
    name: `Treatment ${index + 1}`, price: `R${index + 1}`, description: "Long description ".repeat(30),
  }));
  const largeNodes = [
    { id: "employee-1", type: "ai_employee", config: {} },
    { id: "large-catalog", type: "catalog", config: { title: "Treatments", items: manyItems } },
  ];
  const result = getStructuredAiEmployeeKnowledge(largeNodes, "employee-1", "list all treatments");
  assert.ok(result.join("\n").length <= 6500);
  assert.ok(!result.join("\n").includes("Long description"));
});

test("expands clinic location phrases to address terms for PDF retrieval", () => {
  const terms = normalizeAiEmployeeSearchTerms("get me info about your clinics locations");
  for (const term of ["clinic", "clinics", "location", "locations", "address", "addresses", "branch"]) {
    assert.ok(terms.includes(term), `missing expanded location term: ${term}`);
  }
});

test("retrieves a structured location when asked for clinic locations", () => {
  const result = getStructuredAiEmployeeKnowledge(nodes, "employee-1", "get me info about your clinics locations");
  assert.ok(result.some((entry) => entry.includes("Crownwood Road")));
});
