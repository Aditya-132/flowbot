"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

test("autonomous AI Employee does not exit into the flow when customer types menu/back/0", async () => {
  for (const message of ["0", "menu", "back", "exit"]) {
    const flow = {
      nodes: [
        { id: "employee", type: "ai_employee", config: {} },
        { id: "welcome", type: "welcome", config: { message: "WELCOME FLOW SHOULD NOT RUN" } },
      ],
      edges: [{ from: "employee", fromPort: 0, to: "welcome" }],
    };
    const session = {
      state: "employee",
      vars: {},
      aiEmployeeAutonomousNodeId: "employee",
    };

    const replies = await handleMessage(flow, message, session);

    assert.equal(session.state, "employee", message);
    assert.deepEqual(replies, ["I'm here to help. What would you like me to take care of?"]);
    assert.equal(replies.some((reply) => reply.includes("WELCOME FLOW SHOULD NOT RUN")), false);
  }
});
