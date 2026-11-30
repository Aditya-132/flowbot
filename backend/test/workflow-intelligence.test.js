const test = require("node:test");
const assert = require("node:assert/strict");
const { inspectFlow, optimizeFlow, generateTests } = require("../workflow-intelligence");

const sample = {
  nodes: [
    { id: "w", type: "welcome", config: {} },
    { id: "m", type: "menu", config: { options: ["A", "B"] } },
    { id: "a", type: "goodbye", config: {} },
    { id: "orphan", type: "text", config: { message: "unused" } },
  ],
  edges: [{ from: "w", fromPort: 0, to: "m" }, { from: "m", fromPort: 0, to: "a" }],
};

test("reports missing menu branch and unreachable blocks", () => {
  const report = inspectFlow(sample);
  assert.equal(report.valid, true);
  assert.ok(report.issues.some(x => x.code === "unwired_output" && x.port === 1));
  assert.ok(report.issues.some(x => x.code === "unreachable" && x.nodeId === "orphan"));
});

test("optimizer returns suggestions without mutating the flow", () => {
  const before = JSON.stringify(sample);
  const result = optimizeFlow(sample);
  assert.equal(result.safeToApplyAutomatically, false);
  assert.ok(result.suggestions.length >= 2);
  assert.equal(JSON.stringify(sample), before);
});

test("test generator creates deterministic path descriptions", () => {
  const result = generateTests(sample);
  assert.ok(result.tests.some(x => x.outcome === "ends"));
  assert.equal(result.note.includes("No WhatsApp"), true);
});

test("rejects multiple Welcome blocks", () => {
  const report = inspectFlow({ nodes: [...sample.nodes, { id: "w2", type: "welcome" }], edges: [] });
  assert.equal(report.valid, false);
  assert.ok(report.issues.some(x => x.code === "welcome_count"));
});

test("canonical block catalog exposes every supported FlowBot block", () => {
  const catalog = require("../block-catalog");
  assert.ok(catalog.listBlocks().length >= 40);
  assert.equal(new Set(catalog.BLOCKS.map((block) => block[0])).size, catalog.BLOCKS.length);
  for (const block of catalog.BLOCKS) {
    assert.ok(catalog.getBlock(block[0]));
    assert.equal(typeof catalog.getBlock(block[0]).description, "string");
    assert.ok(Array.isArray(catalog.getBlock(block[0]).configFields));
  }
});

test("resolver handover is catalogued as a terminal handover block", () => {
  const catalog = require("../block-catalog");
  const block = catalog.getBlock("human_handoff_resolver");
  assert.equal(block.label, "Human Handover (Resolver)");
  assert.ok(block.configFields.includes("resolverName"));
  assert.ok(block.configFields.includes("countryCode"));
  assert.ok(block.configFields.includes("phone"));
  assert.equal(catalog.outputCount("human_handoff_resolver", {}), 0);
});

test("catalog output counts match branching configuration", () => {
  const catalog = require("../block-catalog");
  assert.equal(catalog.outputCount("menu", { options: ["A", "B", "C"] }), 3);
  assert.equal(catalog.outputCount("business_hours", {}), 2);
  assert.equal(catalog.outputCount("csat", {}), 5);
  assert.equal(catalog.outputCount("goodbye", {}), 0);
});
