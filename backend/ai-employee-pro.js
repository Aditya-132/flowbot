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
  // Six is already more than a day of real news; past that the oldest notes are
  // paying for themselves out of the reply budget.
  for (const update of live.slice(0, 6)) {
    const when = update.created_at ? new Date(update.created_at).toISOString().slice(0, 10) : "";
    lines.push(`- ${clean(update.body, 220)}${when ? ` (${when})` : ""}`);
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
function formatCustomerRecord(records, { maxFields = 14, maxValue = 100, priority = [] } = {}) {
  const merged = new Map();
  for (const record of records || []) {
    const data = record && typeof record.data === "object" && !Array.isArray(record.data) ? record.data : null;
    if (!data) continue;
    for (const [key, value] of Object.entries(data)) {
      const field = String(key).trim();
      if (!field || SENSITIVE.test(field) || merged.has(field)) continue;
      if (value == null || String(value).trim() === "") continue;
      merged.set(field, clean(typeof value === "object" ? JSON.stringify(value) : value, maxValue));
    }
  }
  if (!merged.size) return "";
  // When there is more on file than fits, keep what this business uses most rather than
  // whichever keys happened to be written first.
  let entries = [...merged];
  if (entries.length > maxFields) {
    const rank = new Map((priority || []).map((f, index) => [String(f?.field ?? f), index]));
    entries = entries
      .sort((a, b) => (rank.get(a[0]) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b[0]) ?? Number.MAX_SAFE_INTEGER))
      .slice(0, maxFields);
  }
  const lines = ["ALREADY ON FILE (use it, never ask again):"];
  for (const [field, value] of entries) lines.push(`- ${field.replace(/_/g, " ")}: ${value}`);
  lines.push("If a detail looks stale, confirm just that one.");
  return lines.join("\n");
}

/** Facts from the live conversation, kept whatever they are named. */
function formatSessionFacts(vars, { maxFields = 6, maxValue = 100 } = {}) {
  const entries = Object.entries(vars || {})
    .filter(([key, value]) => key && !SENSITIVE.test(key) && value != null && String(value).trim() !== "")
    .slice(0, maxFields);
  if (!entries.length) return "";
  return ["FROM THIS CONVERSATION:", ...entries.map(([key, value]) =>
    `- ${String(key).replace(/_/g, " ")}: ${clean(typeof value === "object" ? JSON.stringify(value) : value, maxValue)}`)].join("\n");
}

/**
 * The customer's name and their last order, from the variables saved against their
 * contact. These outlive the chat session — a cart checkout writes the order here and
 * the session is cleaned twelve hours later — so this is what makes a customer who
 * comes back next month still known by name and by what they bought.
 */
function formatKnownCustomer(saved) {
  if (!saved) return "";
  const vars = saved.vars && typeof saved.vars === "object" ? saved.vars : {};
  const pick = (...keys) => {
    for (const key of keys) {
      const value = vars[key];
      if (value != null && String(value).trim() !== "") return clean(value, 160);
    }
    return "";
  };
  const name = clean(saved.name || pick("name", "customer_name", "full_name"), 60);
  const items = pick("item_list", "items", "order_items", "product", "selected_product");
  const total = pick("total", "order_total", "amount");
  const orderId = pick("order_id", "orderId", "order_number");
  const when = saved.updated_at ? new Date(saved.updated_at).toISOString().slice(0, 10) : "";

  const lines = [];
  if (name) lines.push(`- Their name is ${name}. Use it.`);
  if (items || total || orderId) {
    const parts = [items, total ? `total ${total}` : "", orderId ? `order ${orderId}` : "", when ? `on ${when}` : ""].filter(Boolean);
    lines.push(`- They have ordered before: ${parts.join(" · ").slice(0, 300)}`);
    lines.push("  Refer to that order naturally if it is relevant; do not re-ask what they bought.");
  }
  if (!lines.length) return "";
  return ["YOU ALREADY KNOW THIS PERSON:", ...lines].join("\n");
}

/** The record shape the employee has taught itself, so it knows what it keeps. */
function formatRecordSchema(fields) {
  const known = (fields || []).filter((f) => f && f.field);
  if (!known.length) return "";
  // Samples teach the format of a field; after the first few they only repeat the point.
  const lines = ["DETAILS YOU KEEP ABOUT CUSTOMERS (learned from what you have saved):"];
  known.slice(0, 12).forEach((field, index) => {
    const label = String(field.field).replace(/_/g, " ");
    const sample = index < 5 && field.sample ? ` e.g. ${clean(field.sample, 24)}` : "";
    lines.push(`- ${label} (${field.kind})${sample}`);
  });
  lines.push("Save new details under the closest existing name.");
  return lines.join("\n");
}

/**
 * Assemble the Pro additions. Capped as a whole: context is the one place where a
 * busy business quietly becomes an expensive one.
 */
function buildProContext({ updates, profile, saved, record, vars, fields, capture = true } = {}, { maxChars = 1800, now = Date.now() } = {}) {
  const recordBlock = formatCustomerRecord(record, { priority: fields });
  // The schema exists to tell the employee which names to save under. A customer who
  // already has a record demonstrates those names in the block above, so sending both
  // pays twice for one instruction. It goes to a stranger only — and only to an
  // employee that captures data at all.
  const schemaBlock = recordBlock || !capture ? "" : formatRecordSchema(fields);
  // Order matters: today's news, then who they are, then what we hold on them, then
  // this conversation, and only last the shape of the store.
  const parts = [
    formatDailyUpdates(updates),
    // Name and last order go first among the "who is this" blocks: they are the two
    // facts a customer notices being forgotten.
    formatKnownCustomer(saved),
    formatCustomerProfile(profile, now),
    recordBlock,
    formatSessionFacts(vars),
    schemaBlock,
  ].filter(Boolean);
  if (!parts.length) return "";
  return parts.join("\n\n").slice(0, maxChars);
}

module.exports = { formatDailyUpdates, formatKnownCustomer, formatCustomerProfile, formatCustomerRecord, formatSessionFacts, formatRecordSchema, buildProContext, describeGap };
