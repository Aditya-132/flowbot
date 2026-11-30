// ============================================================
// Helpers for the per-bot "collected data" table (bot_variables).
// Pure functions — no database or framework — so they are unit-testable.
// ============================================================

const VAR_KEY_LIMIT = 50;
const VAR_VALUE_LIMIT = 2000;

/**
 * Who is this conversation with, as shown in the data table?
 *  - simulator  → one shared row, phone "simulator"
 *  - widget     → website visitor, no phone (null)
 *  - providers  → the bare phone number (strips Twilio "whatsapp:" and "@c.us" / "@s.whatsapp.net")
 * `contact` is the stable row key; `phone` is what the owner sees.
 */
function contactInfo(channel, from) {
  if (channel === "simulator") return { contact: "simulator", phone: "simulator" };
  if (channel === "widget") return { contact: String(from), phone: null };
  const phone = String(from || "").replace(/^whatsapp:/i, "").replace(/@.*$/, "").trim();
  return { contact: String(from), phone: phone || null };
}

/** Keep only plain string-able values, bounded in count and size. */
function cleanVars(vars) {
  const clean = {};
  let count = 0;
  for (const [k, v] of Object.entries(vars || {})) {
    if (count >= VAR_KEY_LIMIT) break;
    if (v === undefined || v === null || typeof v === "object") continue;
    clean[String(k).slice(0, 64)] = String(v).slice(0, VAR_VALUE_LIMIT);
    count++;
  }
  return { clean, count };
}

module.exports = { contactInfo, cleanVars, VAR_KEY_LIMIT, VAR_VALUE_LIMIT };
