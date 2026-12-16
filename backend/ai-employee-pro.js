"use strict";

// Context the AI Employee Pro block gets on top of everything an AI Employee already
// receives (PDF knowledge, the flow's own JSON, conversation memory, saved records).
//
// Three additions, each answering something a human colleague would simply know:
//   - what the owner said today, which outranks a PDF written months ago
//   - who this customer is, so "when is my appointment?" does not need a phone number
//   - which details we keep on file, learned from the records actually written
//   - everything already saved about the person now typing, whatever it is called
//
// Everything here is text for a prompt, built from already-fetched rows. Keeping it
// pure keeps it testable and keeps token budgets visible in one place.

const DAY = 86400000;

const clean = (value, max) => {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
};

/** Owner's notes for today. Highest-priority facts, so they are stated as such. */
function formatDailyUpdates(updates) {
  const live = (updates || []).filter((u) => u && u.body);
  if (!live.length) return "";
  const lines = [
    "TODAY'S UPDATES FROM THE OWNER — these are the most current facts you have.",
    "Where one of these contradicts a document or an older answer, follow the update and say so plainly.",
  ];
  for (const update of live.slice(0, 10)) {
    const when = update.created_at ? new Date(update.created_at).toISOString().slice(0, 10) : "";
    lines.push(`- ${clean(update.body, 300)}${when ? ` (posted ${when})` : ""}`);
  }
  return lines.join("\n");
}

function describeGap(from, to) {
  if (!from || !to) return "";
  const days = Math.floor((new Date(to).getTime() - new Date(from).getTime()) / DAY);
  if (!Number.isFinite(days) || days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? "about a month ago" : `about ${months} months ago`;
}

/**
 * Who this customer is. Written as recall rather than data so the reply sounds like a
 * colleague who remembers them, and with an explicit instruction not to recite it:
 * knowing someone's history is not permission to read it back at them.
 */
function formatCustomerProfile(profile, now = Date.now()) {
  if (!profile) return "";
  const lines = ["WHO YOU ARE TALKING TO (you already know this — do not ask again, and do not recite it back unprompted):"];
  if (profile.messages > 1) {
    const since = profile.firstSeen ? describeGap(profile.firstSeen, now) : "";
    lines.push(`- Not a new contact: ${profile.messages} messages from them so far${since ? `, first wrote ${since}` : ""}.`);
  }
  if (profile.lastSeen) {
    const gap = describeGap(profile.lastSeen, now);
    if (gap && gap !== "today") lines.push(`- Their previous message to you was ${gap}.`);
  }
  const bookings = (profile.bookings || []).filter((b) => b && b.booking_date);
  if (bookings.length) {
    const today = new Date(now).toISOString().slice(0, 10);
    for (const booking of bookings.slice(0, 3)) {
      const date = String(booking.booking_date).slice(0, 10);
      const when = booking.booking_time ? `${date} at ${booking.booking_time}` : date;
      const tense = date >= today ? "Upcoming" : "Past";
      lines.push(`- ${tense} appointment: ${when}${booking.status && booking.status !== "confirmed" ? ` (${booking.status})` : ""}.`);
    }
  }
  return lines.length > 1 ? lines.join("\n") : "";
}

const SENSITIVE = /(password|passcode|secret|token|api.?key|card.?number|cvv|otp|bank.?account)/i;

/**
 * Everything already on file about the customer who just wrote in.
 *
 * Deliberately not filtered by a list of expected field names. The storage is dynamic —
 * a clinic saves "allergy", a salon saves "preferred stylist", a gym saves "membership
 * id" — and a whitelist silently drops exactly the details that make a returning
 * customer feel known. Newest record wins per field; sensitive-looking keys never
 * travel into a prompt at all.
 */
function formatCustomerRecord(records, { maxFields = 24, maxValue = 120 } = {}) {
  const merged = new Map();
  for (const record of records || []) {
    const data = record && typeof record.data === "object" && !Array.isArray(record.data) ? record.data : null;
    if (!data) continue;
    for (const [key, value] of Object.entries(data)) {
      const field = String(key).trim();
      if (!field || SENSITIVE.test(field) || merged.has(field)) continue;
      if (value == null || String(value).trim() === "") continue;
      merged.set(field, clean(typeof value === "object" ? JSON.stringify(value) : value, maxValue));
      if (merged.size >= maxFields) break;
    }
    if (merged.size >= maxFields) break;
  }
  if (!merged.size) return "";
  const lines = ["ALREADY ON FILE FOR THIS CUSTOMER (from earlier conversations — use it, never ask for it again):"];
  for (const [field, value] of merged) lines.push(`- ${field.replace(/_/g, " ")}: ${value}`);
  lines.push("If something here looks out of date, confirm that one detail rather than starting over.");
  return lines.join("\n");
}

/** Facts from the live conversation, kept whatever they are named. */
function formatSessionFacts(vars, { maxFields = 10, maxValue = 120 } = {}) {
  const entries = Object.entries(vars || {})
    .filter(([key, value]) => key && !SENSITIVE.test(key) && value != null && String(value).trim() !== "")
    .slice(0, maxFields);
  if (!entries.length) return "";
  return ["FROM THIS CONVERSATION SO FAR:", ...entries.map(([key, value]) =>
    `- ${String(key).replace(/_/g, " ")}: ${clean(typeof value === "object" ? JSON.stringify(value) : value, maxValue)}`)].join("\n");
}

/** The record shape the employee has taught itself, so it knows what it keeps. */
function formatRecordSchema(fields) {
  const known = (fields || []).filter((f) => f && f.field);
  if (!known.length) return "";
  const lines = ["DETAILS YOU KEEP ON FILE FOR CUSTOMERS (learned from what you have saved before):"];
  for (const field of known.slice(0, 20)) {
    const label = String(field.field).replace(/_/g, " ");
    const sample = field.sample ? ` e.g. ${clean(field.sample, 40)}` : "";
    lines.push(`- ${label} (${field.kind})${sample}`);
  }
  lines.push("Save anything new you learn under the closest existing name so one customer's details stay together.");
  return lines.join("\n");
}

/**
 * Assemble the Pro additions. Capped as a whole: context is the one place where a
 * busy business quietly becomes an expensive one.
 */
function buildProContext({ updates, profile, record, vars, fields } = {}, { maxChars = 2600, now = Date.now() } = {}) {
  // Order matters: today's news, then who they are, then what we hold on them, then
  // this conversation, and only last the shape of the store — the least urgent of the five.
  const parts = [
    formatDailyUpdates(updates),
    formatCustomerProfile(profile, now),
    formatCustomerRecord(record),
    formatSessionFacts(vars),
    formatRecordSchema(fields),
  ].filter(Boolean);
  if (!parts.length) return "";
  return parts.join("\n\n").slice(0, maxChars);
}

module.exports = { formatDailyUpdates, formatCustomerProfile, formatCustomerRecord, formatSessionFacts, formatRecordSchema, buildProContext, describeGap };
