const test = require("node:test");
const assert = require("node:assert/strict");
const { completeConnections, layout } = require("../assistant");

test("completeConnections wires disconnected blocks from reachable free output ports", () => {
  const nodes = [
    { id: "w", type: "welcome", config: {} },
    { id: "m", type: "menu", config: { options: ["A", "B"] } },
    { id: "a", type: "text", config: {} },
    { id: "b", type: "text", config: {} },
    { id: "orphan", type: "goodbye", config: {} },
  ];
  const edges = [
    { id: "e1", from: "w", fromPort: 0, to: "m" },
    { id: "e2", from: "m", fromPort: 0, to: "a" },
    { id: "e3", from: "m", fromPort: 1, to: "b" },
  ];
  const repaired = completeConnections(nodes, edges);
  assert.equal(repaired.length, 4);
  assert.deepEqual(repaired[3], { id: "e4", from: "b", fromPort: 0, to: "orphan" });
  assert.equal(completeConnections(nodes, repaired).length, repaired.length);
});

test("layout assigns distinct two-dimensional canvas positions", () => {
  const nodes = [
    { id: "w", type: "welcome", config: {} },
    { id: "m", type: "menu", config: { options: ["A", "B"] } },
    { id: "a", type: "text", config: {} },
    { id: "b", type: "text", config: {} },
    { id: "a1", type: "text", config: {} },
    { id: "b1", type: "text", config: {} },
  ];
  const edges = [
    { from: "w", fromPort: 0, to: "m" },
    { from: "m", fromPort: 0, to: "a" },
    { from: "m", fromPort: 1, to: "b" },
    { from: "a", fromPort: 0, to: "a1" },
    { from: "b", fromPort: 0, to: "b1" },
  ];
  layout(nodes, edges);
  assert.ok(nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y)));
  assert.ok(nodes.find((node) => node.id === "a").y !== nodes.find((node) => node.id === "b").y);
  assert.ok(nodes.find((node) => node.id === "a1").x > nodes.find((node) => node.id === "a").x);
});
