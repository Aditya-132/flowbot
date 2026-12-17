"use strict";

// Owner-in-the-loop learning for the AI Employee.
//
// The employee already queues a question it could not answer (ai_employee_learning_questions)
// and already serves owner-approved answers back (ai_employee_verified_knowledge). What was
// missing is the loop between those two: nobody told the owner a question was waiting, and the
// customer who asked it never heard back. This module owns that loop's text and parsing —
// who counts as an owner, what the owner can type on WhatsApp, and what everyone reads.
//
// Commands an owner can send to the bot's own WhatsApp number:
//   #a12 <answer>              answer open question 12
//   #learn <question> | <answer>   teach a fact nobody asked for yet
//   #q                         list the open questions
//   #update <text>             post today's update (closed early, new offer, staff out)
// They mirror the existing "#<ticket id>" resolver command, so one number can do both.

const MAX_QUESTION = 1200;
const MAX_ANSWER = 6000;

function normalizePhone(value) {
  return String(value || "").replace(/\D/g, "");
}

/** Owner/expert numbers configured for this AI Employee block, as digit-only strings. */
function ownerNumbers(settings) {
  const raw = settings?.learningOwnerNumbers;
  const list = Array.isArray(raw) ? raw : String(raw || "").split(/[,\n;]/);
  const out = [];
  for (const entry of list) {
    const phone = normalizePhone(entry);
    // Shorter than 7 digits is never a reachable WhatsApp number — usually a stray
    // separator or a half-typed entry, and sending there would leak the question.
    if (phone.length >= 7 && !out.includes(phone)) out.push(phone);
  }
  return out.slice(0, 5);
}

/**
 * Owner numbers match on suffix, because providers hand back the sender in several
 * shapes (with country code, without, with a leading zero) and the owner types one.
 */
function isOwnerNumber(settings, phone) {
  const sender = normalizePhone(phone);
  if (sender.length < 7) return false;
  return ownerNumbers(settings).some((owner) =>
    owner === sender || owner.endsWith(sender) || sender.endsWith(owner));
}

/** Owner alerts are on by default once at least one number is configured. */
function alertsEnabled(settings) {
  if (!ownerNumbers(settings).length) return false;
  return settings?.learningOwnerAlerts !== false;
}

/**
 * Parse an owner command. Returns null for ordinary text so an owner who is also a
 * customer can keep talking to their own bot normally.
 */
function parseOwnerCommand(text) {
  const clean = String(text || "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
    .trim();
  if (!clean.startsWith("#")) return null;

  const answer = /^#\s*a\s*(\d{1,15})\s+([\s\S]+)$/i.exec(clean);
  if (answer) {
    return { kind: "answer", questionId: answer[1], answer: answer[2].trim().slice(0, MAX_ANSWER) };
  }
  // "#a12" with nothing after it is a common half-sent message; name the mistake
  // instead of falling through to "unknown command".
  if (/^#\s*a\s*\d{1,15}\s*$/i.test(clean)) {
    return { kind: "answer_missing_text", questionId: /\d+/.exec(clean)[0] };
  }

  const learn = /^#\s*learn\s+([\s\S]+)$/i.exec(clean);
  if (learn) {
    const body = learn[1];
    const split = body.indexOf("|");
    if (split === -1) return { kind: "learn_malformed" };
    return {
      kind: "learn",
      question: body.slice(0, split).trim().slice(0, MAX_QUESTION),
      answer: body.slice(split + 1).trim().slice(0, MAX_ANSWER),
    };
  }

  const update = /^#\s*update\s+([\s\S]+)$/i.exec(clean);
  if (update) return { kind: "update", body: update[1].trim().slice(0, 600) };
  if (/^#\s*update\s*$/i.test(clean)) return { kind: "update_missing_text" };

  if (/^#\s*q(uestions)?\s*$/i.test(clean)) return { kind: "list" };
  return null;
}

const shorten = (value, max) => {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
};

/** Sent to the owner the first time a question is queued. */
function ownerAlert(question, questionId, waitingCount) {
  const waiting = waitingCount > 1
    ? `${waitingCount} customers are waiting on this.`
    : "A customer is waiting on this.";
  return [
    "🧠 Your AI employee could not answer this:",
    "",
    `"${shorten(question, 400)}"`,
    "",
    waiting,
    `Reply with:  #a${questionId} your answer`,
    "",
    "It will answer everyone waiting and remember this from now on.",
  ].join("\n");
}

/** Sent to the owner after their answer is stored. */
function ownerAnswerConfirmation(question, deliveredCount) {
  const delivered = deliveredCount > 0
    ? `Sent to ${deliveredCount} waiting customer${deliveredCount === 1 ? "" : "s"}.`
    : "Nobody was still waiting, so it was only saved.";
  return [`✅ Learned: "${shorten(question, 160)}"`, delivered, "Future customers get this answer automatically."].join("\n");
}

/** Sent to each customer who asked while the answer was missing. */
function customerFollowUp(question, answer) {
  return [`Thanks for waiting — about "${shorten(question, 160)}":`, "", String(answer || "").trim()].join("\n");
}

function ownerQuestionList(rows) {
  if (!rows.length) return "✅ No open questions. Your AI employee is answering everything it is asked.";
  const lines = ["🧠 Open questions waiting for you:", ""];
  for (const row of rows.slice(0, 10)) {
    const waiting = Number(row.waiting || 0);
    lines.push(`#a${row.id} — "${shorten(row.question, 120)}"${waiting ? ` (${waiting} waiting)` : ""}`);
  }
  lines.push("", "Answer one with:  #a<id> your answer");
  return lines.join("\n");
}

/**
 * Sent to a customer whose question the owner never answered. Saying nothing is worse
 * than admitting it: the employee promised to come back, so it comes back either way.
 */
function customerNoAnswerYet(question) {
  return [
    `About "${shorten(question, 160)}" — I'm sorry, I still don't have a confirmed answer for you.`,
    "",
    "I've passed it to our team. Reply here any time and someone will pick it up.",
  ].join("\n");
}

/** Second ping to the owner, naming what their silence cost. */
function ownerStaleAlert(question, questionId, hours, customerCount) {
  return [
    `⏰ Still unanswered after ${hours} hour${hours === 1 ? "" : "s"}:`,
    "",
    `"${shorten(question, 300)}"`,
    "",
    `${customerCount} customer${customerCount === 1 ? " was" : "s were"} told we would get back to them, and ${customerCount === 1 ? "has" : "have"} now been told we still don't have an answer.`,
    `Answer it with:  #a${questionId} your answer`,
  ].join("\n");
}

function ownerLearnConfirmation(question) {
  return `✅ Learned: "${shorten(question, 160)}"\nYour AI employee will use this from now on.`;
}

/** Confirms a note the owner posted from their phone. */
function ownerUpdateConfirmation(body, hours) {
  const until = hours > 0
    ? `It stays live for ${hours} hour${hours === 1 ? "" : "s"}, then expires on its own.`
    : "It stays live until you remove it from the Learning Center.";
  return [`📌 Noted: "${shorten(body, 200)}"`, until, "Your employee will follow this over anything older."].join("\n");
}

const UPDATE_USAGE = "To post today's update, send:\n#update <what changed>\n\nExample:\n#update Closing at 5pm today — Dr. Shah is away.";

const LEARN_USAGE = "To teach an answer, send:\n#learn <question> | <answer>\n\nExample:\n#learn Do you offer home visits? | Yes, within 10 km for ₹300 extra.";

/** Appointment reminder for the customer, in the business's own timezone. */
function bookingReminder(booking, businessName) {
  const when = booking.booking_time
    ? `${booking.booking_date} at ${booking.booking_time}`
    : String(booking.booking_date || "");
  const who = String(booking.customer_name || "").trim();
  return [
    who ? `Hi ${who}, a reminder about your appointment.` : "A reminder about your appointment.",
    "",
    `📅 ${when} (${booking.timezone || "local time"})`,
    businessName ? `📍 ${businessName}` : "",
    "",
    "Reply here if you need to reschedule or cancel.",
  ].filter(Boolean).join("\n");
}

module.exports = {
  normalizePhone,
  ownerNumbers,
  isOwnerNumber,
  alertsEnabled,
  parseOwnerCommand,
  ownerAlert,
  ownerAnswerConfirmation,
  ownerQuestionList,
  ownerLearnConfirmation,
  ownerUpdateConfirmation,
  UPDATE_USAGE,
  customerFollowUp,
  customerNoAnswerYet,
  ownerStaleAlert,
  bookingReminder,
  LEARN_USAGE,
};
