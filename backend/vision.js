"use strict";

// Reading photos a customer sends — a prescription, a meter reading, a damaged part,
// a payment screenshot. The Image Reader block asks for one, this turns it into text.
//
// Groq's OpenAI-compatible endpoint carries the image inline as a data URI, so there is
// no public URL to host and nothing of the customer's to leak. GROQ_VISION_MODEL exists
// because hosted vision model ids change faster than this file will: when Groq retires
// one, the owner sets the env var rather than waiting for a deploy, and the error below
// says exactly that.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";

// Only formats WhatsApp actually delivers as photos. A PDF or a video arrives as a
// document and is not this block's job.
const SUPPORTED = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const MAX_BYTES = 4 * 1024 * 1024;

const model = () => String(process.env.GROQ_VISION_MODEL || DEFAULT_MODEL).trim();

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
  if (!process.env.GROQ_API_KEY) throw new VisionError("NO_KEY", "No GROQ_API_KEY is configured on this FlowBot backend.");
  const mime = normalizeMime(contentType);
  if (!SUPPORTED.has(mime)) throw new VisionError("UNSUPPORTED", `Cannot read ${mime || "that file type"} — send a JPG, PNG or WebP photo.`);
  if (!buffer?.length) throw new VisionError("EMPTY", "The image came through empty.");
  if (buffer.length > MAX_BYTES) throw new VisionError("TOO_LARGE", "That image is too large to read — send a smaller photo.");

  const task = String(instructions || "").trim() ||
    "Describe what this image shows, in plain language, in no more than four sentences.";
  const res = await fetch(GROQ_URL, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model(),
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
    if (res.status === 401 || res.status === 403) throw new VisionError("AUTH", "The GROQ_API_KEY was rejected.");
    if (res.status === 429) throw new VisionError("RATE_LIMIT", "The image reader is rate limited right now.");
    if (/model|decommission|not found/i.test(detail)) {
      throw new VisionError("BAD_MODEL",
        `Groq rejected the vision model "${model()}". Set GROQ_VISION_MODEL to a current one.`);
    }
    throw new VisionError("PROVIDER", `Image reading failed (${res.status}).`);
  }
  const body = await res.json().catch(() => null);
  const text = String(body?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new VisionError("EMPTY_REPLY", "The image reader returned nothing.");
  return text.slice(0, maxChars);
}

module.exports = { readImage, VisionError, SUPPORTED, MAX_BYTES, DEFAULT_MODEL, normalizeMime };
