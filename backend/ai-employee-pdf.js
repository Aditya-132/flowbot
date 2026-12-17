"use strict";

// Loss-aware PDF indexing helpers. Original extracted wording stays in PostgreSQL;
// chunks are only retrieval windows, never summaries or replacements for the source.
function normalizePageText(value) {
  // Keep extracted wording, tabs (table cell boundaries) and line breaks intact.
  // Only remove PDF null bytes and normalize platform line endings.
  return String(value || "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n");
}

function splitPage(pageText, pageNumber, { maxChars = 1400, overlap = 120 } = {}) {
  const text = normalizePageText(pageText);
  if (!text.trim()) return [];   // nothing on the page to index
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

const FACT_PATTERNS = [
  ["email", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
  ["url", /\bhttps?:\/\/[^\s<>"]+/gi],
  ["phone", /(?:\+?\d[\d ().-]{7,}\d)/g],
  ["price", /(?:₹|Rs\.?|INR|\$|USD|€|EUR|£|GBP)\s?\d[\d,]*(?:\.\d{1,2})?/gi],
  ["date", /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4})\b/gi],
  ["identifier", /\b(?:SKU|item|product|model|code|ref(?:erence)?)\s*[:#-]?\s*[A-Z0-9][A-Z0-9._/-]{2,}\b/gi],
];

function extractDocumentFacts(pageTexts) {
  const facts = [];
  const seen = new Set();
  const add = (type, value, page, source) => {
    const cleanValue = String(value || "").trim().replace(/[.,;:]+$/, "");
    const key = type + "|" + cleanValue.toLowerCase();
    if (!cleanValue || seen.has(key) || cleanValue.length > 180) return;
    seen.add(key);
    facts.push({ type, value: cleanValue, page, source: String(source || "").trim().slice(0, 260) });
  };
  (Array.isArray(pageTexts) ? pageTexts : []).forEach((pageText, index) => {
    const page = normalizePageText(pageText);
    for (const [type, pattern] of FACT_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(page)) && facts.length < 800) {
        const start = Math.max(0, page.lastIndexOf("\n", match.index) + 1);
        const end = page.indexOf("\n", match.index);
        add(type, match[0], index + 1, page.slice(start, end < 0 ? Math.min(page.length, match.index + 180) : end));
      }
    }
  });
  return facts;
}

function scoreDocumentFacts(facts, question, limit = 24) {
  const terms = String(question || "").toLowerCase().match(/[a-z0-9]{2,}/g) || [];
  const aliases = {
    cost: "price", pricing: "price", amount: "price", fee: "price", fees: "price", charges: "price",
    mobile: "phone", telephone: "phone", call: "phone", contact: "phone",
    expiry: "date", expires: "date", expiration: "date", validity: "date", valid: "date",
    website: "url", link: "url", mail: "email",
    sku: "identifier", model: "identifier", code: "identifier", reference: "identifier",
  };
  const uniqueTerms = [...new Set(terms.flatMap((term) => [term, aliases[term] || ""]))];
  return (Array.isArray(facts) ? facts : []).map((fact) => {
    const haystack = [fact.type, fact.value, fact.source].join(" ").toLowerCase();
    const score = uniqueTerms.reduce((sum, term) => sum + (term && haystack.includes(term) ? (fact.value.toLowerCase().includes(term) ? 3 : 1) : 0), 0);
    return { ...fact, score };
  }).filter((fact) => fact.score > 0).sort((a, b) => b.score - a.score || a.page - b.page).slice(0, limit);
}

function formatDocumentFacts(facts) {
  const list = Array.isArray(facts) ? facts : [];
  if (!list.length) return "";
  return "[Exact facts detected in uploaded PDF — verify against source excerpts]\n" +
    list.map((fact) => `- ${fact.type}: ${fact.value} (PDF page ${fact.page}) | Source: ${fact.source}`).join("\n");
}

function parseTableRow(line) {
  const cells = String(line || "").split("\t").map((cell) => cell.trim());
  return cells.length >= 2 && cells.filter(Boolean).length >= 2 ? cells : null;
}

function extractTables(pageTexts) {
  const pages = Array.isArray(pageTexts) ? pageTexts : [];
  const tables = [];
  const pageRows = pages.map((text, index) => {
    const lines = normalizePageText(text).split("\n");
    const rows = [];
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const cells = parseTableRow(lines[lineIndex]);
      if (cells) rows.push({ page: index + 1, line: lineIndex + 1, cells });
    }
    return { rows, lineCount: lines.length };
  });
  let active = null;
  for (let pageIndex = 0; pageIndex < pageRows.length; pageIndex++) {
    const rows = pageRows[pageIndex].rows;
    const groups = [];
    for (const row of rows) {
      const previous = groups[groups.length - 1];
      if (previous && previous[previous.length - 1].line === row.line - 1) previous.push(row);
      else groups.push([row]);
    }
    for (const group of groups) {
      const width = Math.max(...group.map((row) => row.cells.length));
      if (group.length < 2 || width < 2) continue;
      const first = group[0];
      const canContinue = active &&
        active.lastPage === pageIndex &&
        active.lastLine >= pageRows[pageIndex - 1].lineCount - 5 &&
        active.columnCount === width &&
        first.line <= 5;
      if (canContinue) {
        active.rows.push(...group);
        active.lastPage = pageIndex + 1;
        active.lastLine = group[group.length - 1].line;
        active.continuedAcrossPages = true;
      } else {
        active = {
          id: "table-" + (tables.length + 1),
          startPage: pageIndex + 1,
          endPage: pageIndex + 1,
          lastPage: pageIndex + 1,
          lastLine: group[group.length - 1].line,
          columnCount: width,
          header: group[0].cells,
          rows: group.slice(),
          continuedAcrossPages: false,
        };
        tables.push(active);
      }
    }
    if (!groups.length || !groups.some((group) => group.length >= 2)) active = null;
  }
  return tables.map((table) => ({
    id: table.id,
    startPage: table.startPage,
    endPage: table.lastPage,
    columnCount: table.columnCount,
    header: table.header,
    rows: table.rows.map((row) => ({ page: row.page, line: row.line, cells: row.cells })),
    continuedAcrossPages: table.continuedAcrossPages,
    sourceText: table.rows.map((row) => "[PDF page " + row.page + "] " + row.cells.join(" | ")).join("\n"),
  }));
}

function formatTableContext(tables, question, limit = 8) {
  const terms = String(question || "").toLowerCase().match(/[a-z0-9]{2,}/g) || [];
  const scored = (Array.isArray(tables) ? tables : []).map((table) => {
    const source = [table.header, ...table.rows.map((row) => row.cells)].flat().join(" ").toLowerCase();
    const score = terms.reduce((sum, term) => sum + (source.includes(term) ? 1 : 0), 0);
    return { table, score };
  }).filter((item) => item.score > 0 || !terms.length)
    .sort((a, b) => b.score - a.score || a.table.startPage - b.table.startPage)
    .slice(0, limit);
  return scored.map(({ table }) =>
    "[Structured PDF table " + table.id + "; pages " + table.startPage + "-" + table.endPage +
    (table.continuedAcrossPages ? "; continues across page break" : "") + "]\n" +
    table.sourceText
  ).join("\n\n");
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
    // A scanned page that produced only spaces is blank, not readable. The extractor
    // deliberately preserves whitespace now, so length alone no longer answers this.
    pageManifest.push({ page: i + 1, characters: text.length, chunks: pageChunks.length, readable: text.trim().length > 0 });
  }
  const facts = extractDocumentFacts(pages);
  const tables = extractTables(pages);
  return {
    chunks,
    facts,
    tables,
    manifest: {
      version: 2,
      extraction: "pdf-parse-text-layout",
      pageCount: pages.length,
      readablePages: pageManifest.filter((p) => p.readable).length,
      unreadablePages: pageManifest.filter((p) => !p.readable).map((p) => p.page),
      extractedCharacters,
      chunkCount: chunks.length,
      factCount: facts.length,
      tableCount: tables.length,
      tables,
      factTypes: [...new Set(facts.map((fact) => fact.type))],
      preservesSourceText: true,
      sourcePages: pages.map((page) => String(page || "")),
      sourceTextCharacters: pages.reduce((sum, page) => sum + String(page || "").length, 0),
      pages: pageManifest,
      facts,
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

module.exports = { normalizePageText, splitPage, buildPdfIndex, extractDocumentFacts, scoreDocumentFacts, formatDocumentFacts, extractTables, formatTableContext, buildBotStructureJson };
