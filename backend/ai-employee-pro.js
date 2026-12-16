"use strict";

// Context the AI Employee Pro block gets on top of everything an AI Employee already
// receives (PDF knowledge, the flow's own JSON, conversation memory, saved records).
//
// Three additions, each answering something a human colleague would simply know:
//   - what the owner said today, which outranks a PDF written months ago
//   - who this customer is, so "when is my appointment?" does not need a phone number
//   - which details we keep on file, learned from the records actually written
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
function buildProContext({ updates, profile, fields } = {}, { maxChars = 2200, now = Date.now() } = {}) {
  const parts = [formatDailyUpdates(updates), formatCustomerProfile(profile, now), formatRecordSchema(fields)].filter(Boolean);
  if (!parts.length) return "";
  return parts.join("\n\n").slice(0, maxChars);
}

module.exports = { formatDailyUpdates, formatCustomerProfile, formatRecordSchema, buildProContext, describeGap };
