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
