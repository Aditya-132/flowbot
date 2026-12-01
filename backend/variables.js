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

/**
 * Variables the engine writes for its own routing (menu answers, handover flag, validation
 * errors). They are not data the customer gave, so they never belong in the data table.
 * Variables the owner names themselves (Collect Info {name}, {email}, Set Variable …) stay.
 */
const INTERNAL_VARS = new Set([
  "choice", "handoff",
  "menu_choice", "clickable_menu_choice", "quick_reply_choice", "language_choice", "lead_qualify_choice", "interactive_list_choice",
]);
const isInternalVar = (k) => INTERNAL_VARS.has(k) || /_error$/.test(k);

/** Keep only plain string-able values, bounded in count and size. */
function cleanVars(vars) {
  const clean = {};
  let count = 0;
  for (const [k, v] of Object.entries(vars || {})) {
    if (count >= VAR_KEY_LIMIT) break;
    if (isInternalVar(k)) continue;
    if (v === undefined || v === null || typeof v === "object") continue;
    clean[String(k).slice(0, 64)] = String(v).slice(0, VAR_VALUE_LIMIT);
    count++;
  }
  return { clean, count };
}

/* ---------- data table: who is this person, and which columns to show ---------- */

// Collect Info family: which variable each block stores into (mirrors engine.js collectConfig).
const FIXED_FIELD = { collect_email: "email", collect_phone: "phone", collect_address: "address" };
const FREE_FIELD = new Set(["collect", "collect_number"]);
// Other blocks where the owner names the variable themselves (value = engine's default name when left blank).
const OWNER_FIELD = { set_variable: "value", save_note: "note", csat: "rating" };
// Variables that hold the customer's name. They feed the Name column and still keep their own variable column too.
const NAME_KEYS = ["name", "full_name", "fullname", "customer_name"];

/** Variable names the owner set up in the flow (Collect Info blocks, Set Variable, Save Note, rating, Block Lab ask/set steps), in canvas order. */
function flowFields(nodes) {
  const out = [];
  const add = (k) => { k = String(k || "").trim(); if (k && !isInternalVar(k) && !out.includes(k)) out.push(k); };
  const sorted = [...(Array.isArray(nodes) ? nodes : [])].sort(
    (a, b) => ((a?.y ?? 0) - (b?.y ?? 0)) || ((a?.x ?? 0) - (b?.x ?? 0))
  );
  for (const n of sorted) {
    if (!n) continue;
    if (FIXED_FIELD[n.type]) add(FIXED_FIELD[n.type]);
    else if (FREE_FIELD.has(n.type)) add(n.config?.field || "value");
    else if (OWNER_FIELD[n.type]) add(n.config?.field || OWNER_FIELD[n.type]);
    else if (n.type === "custom" && Array.isArray(n.config?.steps)) {
      for (const s of n.config.steps) if (s && (s.kind === "ask" || s.kind === "set")) add(s.field);
    }
  }
  return out;
}

/** Name shown for a contact: what they typed into the bot wins, else their WhatsApp profile name. */
function displayName(profileName, vars) {
  for (const k of NAME_KEYS) {
    const v = vars && vars[k];
    if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  const p = String(profileName || "").trim();
  return p || null;
}

/** Variables to record for a finished turn: what Goodbye just cleared (carryVars) plus what is still held.
 *  Removes carryVars from the session so it is never saved with the chat. */
function takeFinalVars(session) {
  const carry = session && session.carryVars;
  if (session) delete session.carryVars;
  return { ...(carry || {}), ...((session && session.vars) || {}) };
}

/** Clean a provider-supplied profile name for storage. */
const cleanProfileName = (n) => {
  const t = String(n ?? "").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "").trim().slice(0, 80);
  return t || null;
};

/** Columns = exactly the variables the owner set up in the flow, in canvas order. Nothing the engine stores on its own is added. */
function orderColumns(nodes) {
  return flowFields(nodes).filter((k) => !isInternalVar(k));
}

module.exports = { contactInfo, cleanVars, isInternalVar, takeFinalVars, flowFields, displayName, cleanProfileName, orderColumns, NAME_KEYS, VAR_KEY_LIMIT, VAR_VALUE_LIMIT };
