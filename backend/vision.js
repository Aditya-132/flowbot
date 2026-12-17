"use strict";

// Reading photos a customer sends — a prescription, a meter reading, a damaged part,
// a payment screenshot. The Image Reader block asks for one, this turns it into text.
//
// Sarvam serves this, on the same key and the same account the AI Employee already
// runs on — one key for the whole product, and GLM-5.3-Flash reads images at a small
// fraction of what a hosted Groq vision model costs per reply.
//
// The image travels inline as a base64 data URI: Sarvam rejects remote image URLs
// outright, and inlining means nothing of the customer's photo is ever hosted anywhere.

const SARVAM_URL = "https://api.sarvam.ai/v2/chat/completions";
// Hosted vision models are retired faster than a deploy cycle — the first id this file
// ever shipped with was already gone by the time photos went live. So this is a list,
// tried in order, and the one that answers is remembered for the life of the process.
// VISION_MODEL still overrides everything, for the day a new model lands before this
// list is updated. Order is by cost: ₹13.5/45, ₹14/55, ₹35/90 per 1M tokens.
const DEFAULT_MODELS = ["glm5.3-flash", "deepseekv4.1-flash-1214", "gemma4"];
const DEFAULT_MODEL = DEFAULT_MODELS[0];
let workingModel = null;

// Only formats WhatsApp actually delivers as photos. A PDF or a video arrives as a
// document and is not this block's job.
const SUPPORTED = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const MAX_BYTES = 4 * 1024 * 1024;

// Candidates for this call: an explicit override alone, or the known list with the
// model that last worked moved to the front.
function candidates() {
  const override = String(process.env.VISION_MODEL || process.env.GROQ_VISION_MODEL || "").trim();
  if (override) return [override];
  if (workingModel) return [workingModel, ...DEFAULT_MODELS.filter((m) => m !== workingModel)];
  return [...DEFAULT_MODELS];
}
const model = () => candidates()[0];

function normalizeMime(contentType) {
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (mime === "image/jpg") return "image/jpeg";
  return mime;
}

/** Thrown with a code the block can branch on rather than a wall of provider text. */
class VisionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Describe one image against the owner's instructions.
 * Returns the model's text; throws VisionError for anything the owner can act on.
 */
async function readImage(buffer, contentType, instructions, { maxChars = 1200, signal } = {}) {
  if (!process.env.SARVAM_API_KEY) throw new VisionError("NO_KEY", "No SARVAM_API_KEY is configured on this FlowBot backend.");
  const mime = normalizeMime(contentType);
  if (!SUPPORTED.has(mime)) throw new VisionError("UNSUPPORTED", `Cannot read ${mime || "that file type"} — send a JPG, PNG or WebP photo.`);
  if (!buffer?.length) throw new VisionError("EMPTY", "The image came through empty.");
  if (buffer.length > MAX_BYTES) throw new VisionError("TOO_LARGE", "That image is too large to read — send a smaller photo.");

  const task = String(instructions || "").trim() ||
    "Describe what this image shows, in plain language, in no more than four sentences.";
  let lastModelError = null;
  for (const candidate of candidates()) {
    try {
      const text = await callGroq(candidate, task, mime, buffer, maxChars, signal);
      workingModel = candidate;
      return text;
    } catch (error) {
      // Only a rejected model is worth retrying with another one. A bad key, a rate
      // limit or an oversized image would fail identically on every candidate.
      if (error?.code !== "BAD_MODEL") throw error;
      lastModelError = error;
    }
  }
  throw lastModelError;
}

async function callGroq(modelId, task, mime, buffer, maxChars, signal) {
  const res = await fetch(SARVAM_URL, {
    method: "POST",
    signal,
    // Sarvam authenticates with its own header, not a Bearer token.
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelId,
      // Low temperature: this is extraction, not writing. The same photo should not
      // read differently on a retry.
      temperature: 0.1,
      max_tokens: 700,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: `${task}\n\nIf the image does not contain what is being asked for, say so plainly instead of guessing. Never invent a number, name or amount you cannot actually read.` },
          { type: "image_url", image_url: { url: `data:${mime};base64,${buffer.toString("base64")}` } },
        ],
      }],
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) throw new VisionError("AUTH", "The SARVAM_API_KEY was rejected.");
    if (res.status === 429) throw new VisionError("RATE_LIMIT", "The image reader is rate limited right now.");
    if (/model|decommission|not found/i.test(detail)) {
      // Carry Groq's own words: the next person debugging this should not have to
      // guess whether the model was retired, renamed or simply not on this account.
      throw new VisionError("BAD_MODEL",
        `Sarvam rejected the vision model "${modelId}". ${String(detail).slice(0, 160)}`);
    }
    // Carry the provider's sentence. A bare status code sent the first production
    // debugging session hunting through four possible causes.
    throw new VisionError("PROVIDER", `Image reading failed (${res.status}): ${String(detail).slice(0, 200)}`);
  }
  const body = await res.json().catch(() => null);
  const text = String(body?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new VisionError("EMPTY_REPLY", "The image reader returned nothing.");
  return forWhatsApp(text, maxChars);
}

/**
 * Models answer in Markdown. WhatsApp has never rendered Markdown: "## Left panel"
 * arrives with the hashes showing and "**LIVE**" arrives with the asterisks doubled,
 * so a correct description still reads like a broken one.
 *
 * Trimming also happens on a word, never mid-word — the first production read-out ended
 * "add your personal WhatsApp number as a recipient, th".
 */
function forWhatsApp(text, maxChars) {
  const clean = String(text)
    .replace(/^#{1,6}\s+/gm, "")            // headings: the hashes would show
    .replace(/\*\*(.+?)\*\*/g, "*$1*")     // **bold** is WhatsApp's *bold*
    .replace(/^\s*[*+]\s+/gm, "- ")         // bullet markers WhatsApp does not style
    .replace(/`{1,3}/g, "")                 // code fences and ticks
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars - 1);
  const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "), cut.lastIndexOf(" "));
  return (lastBreak > maxChars * 0.6 ? cut.slice(0, lastBreak) : cut).trimEnd() + "…";
}

module.exports = { readImage, VisionError, SUPPORTED, MAX_BYTES, DEFAULT_MODEL, normalizeMime, forWhatsApp };
