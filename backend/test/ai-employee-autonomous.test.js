"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMessage, isNewBookingRequest, claimsBookingConfirmation } = require("../engine");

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

test("detects new appointment requests that need a real booking action", () => {
  for (const message of [
    "book my appointment",
    "book from 9:00 to 10:00",
    "make me an appointment",
    "schedule my appointment",
    "I'd like to book",
    "book a meeting",
    "schedule a meeting",
    "book me a meeting",
  ]) {
    assert.equal(isNewBookingRequest(message, true), true, message);
  }
});

// The original blocks keep the exact matching they shipped with, filler-word blind
// spot included: an AI Employee already live must not start auto-booking on sentences
// it used to ignore. Only ai_employee_pro passes pro=true.
test("the original blocks keep their original booking phrasings", () => {
  for (const message of ["book appointment", "book a meeting", "book from 9:00 to 10:00", "make me an appointment", "schedule my appointment", "I'd like to book"]) {
    assert.equal(isNewBookingRequest(message), true, message);
  }
  // "my" and "me" are the blind spot: that branch of the original group consumed the
  // word without its trailing space, while the "a/an" branch included one.
  for (const message of ["book my appointment", "book me a meeting"]) {
    assert.equal(isNewBookingRequest(message), false, message);
  }
});

test("does not mistake booking-status questions for new booking requests", () => {
  for (const message of [
    "is my booking confirmed?",
    "what time is my appointment?",
    "I already booked yesterday",
  ]) {
    assert.equal(isNewBookingRequest(message), false, message);
  }
});

test("recognizes unverified appointment confirmation claims", () => {
  for (const reply of [
    "Booking confirmed.",
    "Your appointment is booked.",
    "We have reserved your slot.",
    "We've confirmed your appointment.",
  ]) {
    assert.equal(claimsBookingConfirmation(reply), true, reply);
  }
  assert.equal(claimsBookingConfirmation("That slot is available. Would you like me to confirm the booking?"), false);
});



test("does not mistake an explicit denial for a booking confirmation claim", () => {
  for (const reply of [
    "Your booking is not confirmed yet.",
    "I have not booked the appointment.",
    "The slot is not reserved.",
  ]) {
    assert.equal(claimsBookingConfirmation(reply), false, reply);
  }
});
