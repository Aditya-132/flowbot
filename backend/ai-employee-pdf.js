"use strict";

// Loss-aware PDF indexing helpers. Original extracted wording stays in PostgreSQL;
// chunks are only retrieval windows, never summaries or replacements for the source.
function normalizePageText(value) {
  return String(value || "")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\u00a0]+/g, " ")
    .replace(/[ ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitPage(pageText, pageNumber, { maxChars = 1400, overlap = 120 } = {}) {
  const text = normalizePageText(pageText);
  if (!text) return [];
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maxChars);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n\n", end);
      const line = text.lastIndexOf("\n", end);
      const space = text.lastIndexOf(" ", end);
      const boundary = paragraph > start + maxChars * 0.55 ? paragraph
        : line > start + maxChars * 0.65 ? line
        : space > start + maxChars * 0.75 ? space : end;
      end = boundary;
    }
    const body = text.slice(start, end).trim();
    if (body) chunks.push({ page: pageNumber, content: `[PDF page ${pageNumber}]\n${body}` });
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function buildPdfIndex(pageTexts, options = {}) {
  const pages = Array.isArray(pageTexts) ? pageTexts : [];
  const chunks = [];
  const pageManifest = [];
  let extractedCharacters = 0;
  for (let i = 0; i < pages.length; i++) {
    const text = normalizePageText(pages[i]);
    extractedCharacters += text.length;
    const pageChunks = splitPage(text, i + 1, options);
    chunks.push(...pageChunks);
    pageManifest.push({ page: i + 1, characters: text.length, chunks: pageChunks.length, readable: text.length > 0 });
  }
  return {
    chunks,
    manifest: {
      version: 1,
      extraction: "pdf-parse-text-layout",
      pageCount: pages.length,
      readablePages: pageManifest.filter((p) => p.readable).length,
      unreadablePages: pageManifest.filter((p) => !p.readable).map((p) => p.page),
      extractedCharacters,
      chunkCount: chunks.length,
      preservesSourceText: true,
      pages: pageManifest,
    },
  };
}

const SECRET_KEY = /(password|passwd|secret|token|api.?key|authorization|credential|private.?key|webhook.?secret)/i;
function safeFlowValue(value, depth = 0) {
  if (depth > 8) return "[depth limit]";
  if (Array.isArray(value)) return value.slice(0, 120).map((item) => safeFlowValue(item, depth + 1));
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) continue;
    out[key] = safeFlowValue(child, depth + 1);
  }
  return out;
}

// The whole canvas is the employee's operating manual. Credentials are stripped;
// node IDs, types, connections and business configuration are retained as JSON.
function buildBotStructureJson(nodes, employeeNodeId, maxChars = 18000) {
  const payload = {
    schema: "flowbot.canvas.v1",
    employeeNodeId: String(employeeNodeId || ""),
    nodes: safeFlowValue(Array.isArray(nodes) ? nodes : []),
  };
  const serialized = JSON.stringify(payload);
  if (serialized.length <= maxChars) return serialized;
  // Keep the employee node and connected/business nodes first; retain an explicit
  // truncation marker so the model never mistakes a partial canvas for the whole one.
  const list = Array.isArray(nodes) ? nodes : [];
  const employee = list.find((n) => String(n?.id) === String(employeeNodeId));
  const priority = list.filter((n) => n === employee || /faq|catalog|location|booking|appointment|product|store|payment|human|handoff|schedule/i.test(String(n?.type || "")));
  const fallback = { schema: "flowbot.canvas.v1", employeeNodeId: String(employeeNodeId || ""), nodes: safeFlowValue(priority), truncated: true, originalNodeCount: list.length };
  let result = JSON.stringify(fallback);
  while (result.length > maxChars && fallback.nodes.length > 0) {
    fallback.nodes.pop();
    result = JSON.stringify(fallback);
  }
  if (result.length > maxChars) {
    return JSON.stringify({
      schema: "flowbot.canvas.v1",
      employeeNodeId: String(employeeNodeId || ""),
      truncated: true,
      originalNodeCount: list.length,
      note: "Canvas exceeds the safe context budget; use the relevant configured nodes and ask for missing details only when needed.",
    });
  }
  return result;
}

module.exports = { normalizePageText, splitPage, buildPdfIndex, buildBotStructureJson };
