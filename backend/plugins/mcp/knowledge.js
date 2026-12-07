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


function getIntegrationCatalog() {
  return [
    {
      id: "shopify",
      label: "Shopify Admin integration",
      setupDoc: "shopify",
      connection: "Connect the merchant's own store in FlowBot Integrations using OAuth. MCP can only see stores connected to the authenticated FlowBot account.",
      workflowBlocks: ["shopify_trigger","shopify_list_products","shopify_search_products","shopify_get_product","shopify_get_inventory","shopify_create_product","shopify_update_product","shopify_list_orders","shopify_get_order","shopify_update_order","shopify_add_order_tags","shopify_create_draft_order","shopify_action"],
      triggers: ["order_created","order_updated","order_paid","order_cancelled","order_fulfilled","product_created","product_updated","product_deleted"],
      simulator: "List Products and Search Products read the account's last synced product cache. Other Shopify actions are blocked in simulation. Live writes are only executed by an activated workflow and the connected store's granted scopes.",
      limits: ["Manual product sync: up to 1,000 products per request","List/search actions return at most 20 results with a cursor","Inventory is read-only","Product writes cover title, description and status only","Order writes cover note, tags and draft-order creation","Draft order is not a completed checkout","No Shopify Storefront cart or hosted checkout redirect","Webhook-triggered workflows do not automatically send outbound WhatsApp messages"]
    },
    {
      id: "whatsapp_mini_store",
      label: "Native WhatsApp Mini Store",
      setupDoc: "block-functionality",
      workflowBlocks: ["store_catalog","cart","order_billing","payment_gateway","payment_link"],
      rules: ["Each Store Catalog block supports at most 3 products and one image per product","Multiple Store Catalog blocks share one customer cart","Cart handles quantity changes, item removal and checkout continuation","Order & Billing supports up to 100 items per category/list, separate priceShown and priceUsed, and a combined itemised bill","The native Mini Store is separate from Shopify Admin product sync; it does not automatically mirror Shopify products"]
    },
    {
      id: "payments",
      label: "Payment Gateway",
      setupDoc: "payments",
      workflowBlocks: ["payment_gateway","payment_link"],
      rules: ["Payment Gateway uses the bot owner's own Razorpay or Stripe account","Gateway keys and webhook secrets remain in FlowBot Payment settings and are never exposed through MCP","Port 0 is paid; port 1 is failed/expired/cancelled"]
    }
  ];
}

module.exports = { pages, getBlockCatalog, getIntegrationCatalog, htmlToText };
