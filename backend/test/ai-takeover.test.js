const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage } = require("../engine");

const makeFlow = (extraNodes = [], extraEdges = []) => ({
  id: "autonomous-takeover-test",
  nodes: [
    { id: "welcome", type: "welcome", config: { message: "Welcome" } },
    { id: "takeover", type: "ai_takeover", config: {
      greeting: "Hi, what can I help you with?",
      context: "You are the business's autonomous assistant."
    } },
    ...extraNodes,
    { id: "goodbye", type: "goodbye", config: { message: "Thanks for contacting us. Goodbye!" } },
  ],
  edges: [
    { from: "welcome", fromPort: 0, to: "takeover" },
    ...extraEdges,
  ],
});

async function withSarvamMock(responses, run) {
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  let calls = 0;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async (url, options) => {
    calls++;
    assert.match(String(url), /api\.sarvam\.ai/);
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /autonomous/);
    const response = responses.shift();
    assert.ok(response, "unexpected extra AI request");
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(response) } }] }),
    };
  };
  try {
    await run(() => calls);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
}

test("AI Takeover finishes directly at the configured Goodbye block", async () => {
  const flow = makeFlow();
  await withSarvamMock([{ action: "finish", reply: "All done!" }], async () => {
    const session = { state: null, vars: { customerName: "Riya" } };
    let replies = await handleMessage(flow, "Hello", session);
    assert.match(replies.join("\\n"), /Hi, what can I help you with/);
    assert.equal(session.state, "takeover|takeover");

    replies = await handleMessage(flow, "That's all, thank you", session);
    assert.match(replies.join("\\n"), /Thanks for contacting us\. Goodbye!/);
    assert.equal(session.state, null);
    assert.equal(session.aiTakeoverNodeId, undefined);
    assert.equal(session.aiTakeoverHistory, undefined);
    assert.deepEqual(session.vars, {});
  });
});

test("AI Takeover retains conversation state and history after a plain reply", async () => {
  const flow = makeFlow();
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  const seenBodies = [];
  const responses = [
    { action: "reply", reply: "Our clinic is open from 9 AM to 6 PM." },
    { action: "reply", reply: "Yes, I can help you book an appointment." },
  ];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    seenBodies.push(body);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(responses.shift()) } }] }),
    };
  };
  try {
    const session = { state: null, vars: {} };
    await handleMessage(flow, "Hi", session);
    let replies = await handleMessage(flow, "What are your timings?", session);
    assert.match(replies.join("\\n"), /open from 9 AM to 6 PM/);
    assert.equal(session.state, "takeover|takeover");

    replies = await handleMessage(flow, "Can you book an appointment for me?", session);
    assert.match(replies.join("\\n"), /help you book an appointment/);
    assert.equal(session.state, "takeover|takeover");
    assert.equal(seenBodies.length, 2);
    assert.ok(
      seenBodies[1].messages.some((message) =>
        message.role === "user" && message.content === "What are your timings?"
      ),
      "the second AI request must include the earlier customer message"
    );
    assert.ok(
      seenBodies[1].messages.some((message) =>
        message.role === "assistant" && message.content.includes("open from 9 AM to 6 PM")
      ),
      "the second AI request must include the earlier assistant reply"
    );
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover stays active when the AI provider temporarily fails", async () => {
  const flow = makeFlow();
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let calls = 0;
  global.fetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 503 };
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        action: "reply", reply: "I'm back. I can help you with that."
      }) } }] }),
    };
  };
  try {
    const session = { state: null, vars: {} };
    await handleMessage(flow, "Hi", session);
    let replies = await handleMessage(flow, "Please help me book", session);
    assert.match(replies.join("\\n"), /having trouble guiding this conversation/i);
    assert.equal(session.state, "takeover|takeover");

    replies = await handleMessage(flow, "Can you continue?", session);
    assert.match(replies.join("\\n"), /I'm back/);
    assert.equal(session.state, "takeover|takeover");
    assert.equal(calls, 2);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover can book an appointment through configured collect and confirmation blocks", async () => {
  const flow = makeFlow([
    { id: "appointment", type: "appointment", config: {
      question: "What date and time would you like?",
      ack: "I have your requested time: {appointmentTime}."
    } },
    { id: "booking-confirm", type: "booking_confirm", config: {
      message: "Your appointment request has been received for {appointmentTime}."
    } },
  ], [
    { from: "appointment", fromPort: 0, to: "booking-confirm" },
    { from: "booking-confirm", fromPort: 0, to: "goodbye" },
  ]);

  await withSarvamMock([
    { action: "navigate", nodeId: "appointment" },
  ], async (getCalls) => {
    const session = { state: null, vars: {} };
    await handleMessage(flow, "Hi", session);
    let replies = await handleMessage(flow, "I want to book an appointment", session);
    assert.match(replies.join("\\n"), /What date and time would you like/);
    assert.equal(session.state, "appointment");

    replies = await handleMessage(flow, "Tomorrow at 5 PM", session);
    assert.match(replies.join("\\n"), /I have your requested time: Tomorrow at 5 PM/);
    assert.match(replies.join("\\n"), /Your appointment request has been received/);
    assert.match(replies.join("\\n"), /Thanks for contacting us\. Goodbye!/);
    assert.equal(session.state, null);
    assert.equal(session.aiTakeoverNodeId, undefined);
    assert.equal(session.carryVars.appointmentTime, "Tomorrow at 5 PM");
    assert.equal(getCalls(), 1, "the customer's answer must be consumed by the active block without another AI routing call");
  });
});

test("AI Takeover routes typoed natural-language menu selections to the matching option", async () => {
  const flow = makeFlow([
    { id: "intent-menu", type: "menu", config: {
      prompt: "What would you like to do?",
      options: ["Book Appointment", "View Services"]
    } },
    { id: "appointment", type: "appointment", config: {
      question: "What date and time would you like?",
      ack: "Requested time: {appointmentTime}."
    } },
  ], [
    { from: "takeover", fromPort: 0, to: "intent-menu" },
    { from: "intent-menu", fromPort: 0, to: "appointment" },
  ]);
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  let calls = 0;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => { calls++; throw new Error("The deterministic menu matcher should not call Sarvam"); };
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "Can you book me apointment?", session);
    assert.match(replies.join("\\n"), /What date and time would you like/);
    assert.equal(session.state, "appointment");
    assert.equal(session.vars.choice, "Book Appointment");
    assert.equal(calls, 0);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover retries Sarvam when the provider returns an empty completion", async () => {
  const flow = makeFlow();
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let calls = 0;
  const requestBodies = [];
  global.fetch = async (_url, options) => {
    calls++;
    requestBodies.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => calls === 1
        ? ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: null, refusal: null } }], usage: { completion_tokens: 56 } })
        : ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({
          action: "reply", reply: "Hi! I can help you with that."
        }) } }] }),
    };
  };
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "Hello", session);
    assert.match(replies.join("\\n"), /Hi! I can help you with that/);
    assert.equal(calls, 2);
    assert.equal(requestBodies[0].model, "sarvam-105b");
    assert.equal(requestBodies[1].model, "sarvam-105b");
    assert.equal(requestBodies[0].max_tokens, 4000);
    assert.equal(requestBodies[1].max_tokens, 4000);
    assert.equal(requestBodies[0].reasoning_effort, "low");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover preserves a plain-text model response when JSON formatting is missed", async () => {
  const flow = makeFlow();
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "Yes, I can help you book an appointment. What day works for you?" } }] }),
  });
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "Can you book me an appointment?", session);
    assert.match(replies.join("\\n"), /What day works for you/);
    assert.doesNotMatch(replies.join("\\n"), /What would you like me to help you with/);
    assert.equal(session.state, "takeover|takeover");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover reads typed text parts from provider content arrays", async () => {
  const flow = makeFlow();
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: [
      { type: "text", text: '{"action":"reply","reply":"Our clinic is open today."}' }
    ] } }] }),
  });
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "Are you open?", session);
    assert.match(replies.join("\\n"), /Our clinic is open today/);
    assert.equal(session.state, "takeover|takeover");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover can execute an explicitly configured HTTP integration", async () => {
  const flow = makeFlow([
    { id: "availability-api", type: "http_request", config: {
      method: "GET",
      url: "https://booking.example.test/availability",
      saveAs: "availability",
      jsonPath: "status",
      successMessage: "Availability check completed."
    } },
    { id: "availability-result", type: "text", config: {
      message: "The configured service returned: {availability}."
    } },
  ], [
    { from: "availability-api", fromPort: 0, to: "availability-result" },
    { from: "availability-result", fromPort: 0, to: "goodbye" },
  ]);

  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let apiCalled = false;
  global.fetch = async (url, options) => {
    if (String(url).includes("api.sarvam.ai")) {
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: JSON.stringify({
          action: "navigate",
          nodeId: "availability-api"
        }) } }] }),
      };
    }
    apiCalled = true;
    assert.equal(String(url), "https://booking.example.test/availability");
    assert.equal(options.method, "GET");
    return { ok: true, text: async () => JSON.stringify({ status: "available" }) };
  };

  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "Check appointment availability", session);
    assert.equal(apiCalled, true);
    assert.match(replies.join("\\n"), /Availability check completed/);
    assert.match(replies.join("\\n"), /service returned: available/);
    assert.match(replies.join("\\n"), /Thanks for contacting us\. Goodbye!/);
    assert.equal(session.state, null);
    assert.equal(session.aiTakeoverNodeId, undefined);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test("AI Takeover exposes configured option lists and FAQ answers to its controller", async () => {
  const flow = makeFlow([
    { id: "department", type: "menu", config: {
      prompt: "Which department do you need?",
      options: ["Cardiology", "Gynecology", "Dermatology"]
    } },
    { id: "clinic-faq", type: "faq", config: {
      pairs: [
        { k: "timing", a: "We are open Monday to Saturday, 9 AM to 6 PM." },
        { k: "address", a: "We are at 12 Lake Road, Hyderabad." }
      ]
    } },
    { id: "clinic-location", type: "location", config: {
      title: "Our address",
      address: "My Body Clinic, Suite 205, Lakewood Medical Centre, Ormonde, Johannesburg South, 2091",
      mapsUrl: "https://maps.app.goo.gl/Zc2eyhHuwQB4uNT88"
    } }
  ], [
    { from: "department", fromPort: 0, to: "goodbye" },
    { from: "clinic-faq", fromPort: 0, to: "goodbye" }
  ]);

  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let systemPrompt = "";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    systemPrompt = body.messages[0].content;
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        action: "navigate", nodeId: "department"
      }) } }] }),
    };
  };
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    const replies = await handleMessage(flow, "I want an appointment", session);
    assert.match(systemPrompt, /Cardiology/);
    assert.match(systemPrompt, /Gynecology/);
    assert.match(systemPrompt, /We are open Monday to Saturday, 9 AM to 6 PM/);
    assert.match(systemPrompt, /We are at 12 Lake Road, Hyderabad/);
    assert.match(systemPrompt, /My Body Clinic, Suite 205, Lakewood Medical Centre/);
    assert.match(systemPrompt, /https:\/\/maps\.app\.goo\.gl\/Zc2eyhHuwQB4uNT88/);
    assert.match(systemPrompt, /PRIORITY BUSINESS FACTS/);
    assert.match(systemPrompt, /Answer business FAQs directly/);
    assert.match(replies.join("\\n"), /1\. Cardiology/);
    assert.match(replies.join("\\n"), /2\. Gynecology/);
    assert.equal(session.state, "department");
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});


test("AI Takeover compiles the flow blueprint once and rebuilds it after a flow edit", async () => {
  const flow = makeFlow([
    { id: "clinic-faq", type: "faq", config: {
      pairs: [{ k: "timings", a: "Open from 9 AM to 6 PM." }]
    } }
  ], [
    { from: "clinic-faq", fromPort: 0, to: "goodbye" }
  ]);
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let calls = 0;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify({
      action: "reply", reply: "How else can I help?"
    }) } }] }),
  });
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    await handleMessage(flow, "Hello", session);
    const firstPlan = session.aiTakeoverPlan;
    assert.ok(firstPlan, "the compiled flow blueprint should be persisted in the session");
    assert.equal(firstPlan.version, 1);
    assert.ok(firstPlan.safeNodes.some((node) => node.id === "clinic-faq"));
    assert.ok(firstPlan.safeNodes.find((node) => node.id === "clinic-faq").faqPairs[0].answer.includes("9 AM"));

    await handleMessage(flow, "What are your timings?", session);
    assert.equal(session.aiTakeoverPlan, firstPlan, "unchanged flow should reuse the same compiled blueprint");

    flow.edges.push({ from: "takeover", fromPort: 0, to: "clinic-faq" });
    await handleMessage(flow, "I need help", session);
    assert.notEqual(session.aiTakeoverPlan, firstPlan, "editing the flow should invalidate and rebuild its blueprint");
    assert.ok(session.aiTakeoverPlan.fingerprint !== firstPlan.fingerprint);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});


test("AI Takeover compiles business-manual knowledge and executable process capabilities", async () => {
  const flow = makeFlow([
    { id: "clinic-details", type: "text", config: {
      message: "Our clinic is open Monday to Saturday, 9 AM to 6 PM. Consultation fee is ₹500."
    } },
    { id: "appointment", type: "appointment", config: {
      question: "What date and time would you like?",
      field: "appointmentTime"
    } },
    { id: "booking-api", type: "http_request", config: {
      method: "POST",
      url: "https://booking.example.test/create",
      headers: [{ key: "Authorization", value: "Bearer private-secret" }],
      body: '{"name":"{customerName}"}',
      saveAs: "bookingResult",
      successMessage: "Appointment request submitted."
    } },
    { id: "clinic-faq", type: "faq", config: {
      pairs: [{ k: "Do you provide emergency care?", a: "For emergencies, call the clinic directly." }]
    } }
  ], [
    { from: "clinic-details", fromPort: 0, to: "appointment" },
    { from: "appointment", fromPort: 0, to: "booking-api" },
    { from: "booking-api", fromPort: 0, to: "goodbye" },
    { from: "clinic-faq", fromPort: 0, to: "goodbye" }
  ]);
  const originalFetch = global.fetch;
  const originalKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  let prompt = "";
  global.fetch = async (_url, options) => {
    prompt = JSON.parse(options.body).messages[0].content;
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        action: "reply", reply: "The clinic is open Monday to Saturday."
      }) } }] }),
    };
  };
  try {
    const session = { state: "takeover|takeover", vars: {}, aiTakeoverNodeId: "takeover", aiTakeoverHistory: [] };
    await handleMessage(flow, "What are your timings?", session);
    assert.match(prompt, /Monday to Saturday, 9 AM to 6 PM/);
    assert.match(prompt, /Consultation fee is ₹500/);
    assert.match(prompt, /For emergencies, call the clinic directly/);
    assert.match(prompt, /"executable":true/);
    assert.doesNotMatch(prompt, /private-secret/);
    assert.doesNotMatch(prompt, /booking\.example\.test/);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});
