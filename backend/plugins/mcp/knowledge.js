// Read-only, source-backed knowledge tools for FlowBot MCP clients.
const docs = require("../../docs");
const assistant = require("../../assistant");
const blockCatalog = require("../../block-catalog");

function htmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|tr|li|section|table|pre)>/gi, "\n")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}

const pages = () => docs.DOCS.map((doc) => ({
  slug: doc.slug,
  title: doc.h1 || doc.title,
  path: docs.docPath(doc),
  description: doc.desc,
  text: htmlToText(doc.body),
}));

function getBlockCatalog() {
  return {
    builtInTypes: blockCatalog.BLOCKS.map((block) => block[0]),
    blocks: blockCatalog.listBlocks(),
    customStepKinds: blockCatalog.STEP_KINDS,
    generationCatalog: assistant.CATALOG,
    portRules: blockCatalog.PORT_RULES,
    note: "FlowBot assigns canvas x/y coordinates automatically from the final graph. Keep edge fromPort values aligned with the source block output dots; each edge is rendered as a wire from that exact dot to the target block."
  };
}

module.exports = { pages, getBlockCatalog, htmlToText };
