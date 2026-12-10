// Read-only, source-backed knowledge tools for FlowBot MCP clients.
// Keep this file aligned with backend/block-catalog.js and backend/docs.js.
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
    note: "FlowBot assigns canvas x/y coordinates automatically from the final graph. Keep edge fromPort values aligned with the source block output dots; each edge is rendered as a wire from that exact dot to the target block.",
    sourceOfTruth: ["backend/block-catalog.js", "backend/assistant.js", "backend/docs.js"],
  };
}

function getIntegrationCatalog() {
  return [
    {
      id: "whatsapp_mini_store",
      label: "Native WhatsApp Mini Store",
      setupDoc: "block-functionality",
      overviewDoc: "ai-features",
      workflowBlocks: ["store_catalog", "cart", "order_billing", "ai_shopping_assistant", "payment_gateway", "payment_link"],
      howItWorks: [
        "Store Catalog sends product cards configured in the builder; it does not query a live inventory system.",
        "Catalog capacity is plan-based: Free supports 3 products per Store Catalog block; Starter supports 20 and Scale supports 100. Each product supports one image, and multiple catalog blocks share the same cart.",
        "Multiple Store Catalog blocks and AI Shopping Assistant use the same customer session cart; Cart displays the shared cart and supports quantity changes/removal and checkout continuation.",
        "Connect Cart to address/order confirmation and then Payment Gateway or Payment Link as appropriate.",
        "Order & Billing is a separate itemised-list journey with up to 100 products per list and separate customer-facing priceShown and billing priceUsed values.",
        "Native Mini Store products are not automatically imported from Shopify Admin."
      ],
      safety: ["Never invent product names, prices, specifications, stock or payment status. Use configured catalog data and live integrations only where supported."]
    },
    {
      id: "ai_shopping_assistant",
      label: "AI Shopping Assistant",
      setupDoc: "ai-features",
      relatedDocs: ["block-functionality"],
      workflowBlocks: ["ai_shopping_assistant", "store_catalog", "cart"],
      howItWorks: [
        "The block uses FlowBot-managed Sarvam; the merchant configures only greeting and business instructions. No customer AI API key, provider or model is required in this block.",
        "It searches products configured across the flow's Store Catalog blocks and grounds recommendations in their names, prices, descriptions and specifications. It does not check live inventory.",
        "Each recommended product is rendered in order as image (when available), name and price, description, specifications, then its own Add to Cart action before the next product. Selected products are added to the same session cart used by Store Catalog and Cart. Customers can Find more products or Finish shopping; finishing routes directly to the Cart block.",
        "The assistant must never invent products, prices, availability or product attributes. If no configured product matches, say so and offer a useful next step.",
        "The assistant has no global three-product recommendation cap: it can recommend matching products across all configured Store Catalog blocks. Each individual Store Catalog block still supports at most 3 configured products."
      ],
      limits: ["Each source Store Catalog block remains limited to 3 configured products and one image per product.", "The shared customer cart may aggregate selections from multiple catalog blocks."]
    },
    {
      id: "ai_takeover",
      label: "AI Takeover",
      setupDoc: "ai-features",
      relatedDocs: ["block-functionality"],
      workflowBlocks: ["ai_takeover"],
      howItWorks: [
        "AI Takeover is an optional AI-controlled navigation block. It can choose and execute allowed blocks from the existing workflow, then continue routing on later customer messages.",
        "Its exact configuration fields and output behavior must be read from get_block_details for ai_takeover and the current block catalog.",
        "Sensitive actions are disabled by default and require the explicit allowSensitiveActions setting; keep them disabled unless the business owner has reviewed the consequences.",
        "Respect maxSteps and the configured limit/error messages. Validate and simulate the surrounding flow before activation."
      ],
      safety: ["Never activate a bot or execute a real-world sensitive action from MCP/Sidekick. Creating or editing a bot only saves an inactive draft."]
    },
    {
      id: "shopify",
      label: "Shopify Admin integration",
      setupDoc: "shopify",
      workflowBlocks: ["shopify_trigger", "shopify_list_products", "shopify_search_products", "shopify_get_product", "shopify_get_inventory", "shopify_create_product", "shopify_update_product", "shopify_list_orders", "shopify_get_order", "shopify_update_order", "shopify_add_order_tags", "shopify_create_draft_order", "shopify_action"],
      connection: "Connect the merchant's own store in FlowBot Integrations using OAuth. MCP can only see stores connected to the authenticated FlowBot account.",
      triggers: ["order_created", "order_updated", "order_paid", "order_cancelled", "order_fulfilled", "product_created", "product_updated", "product_deleted"],
      simulator: "List Products and Search Products read the account's last synced product cache. Other Shopify actions are blocked in simulation. Live writes are only executed by an activated workflow and the connected store's granted scopes.",
      limits: ["Manual product sync: up to 1,000 products per request", "List/search actions return at most 20 results with a cursor", "Inventory is read-only", "Product writes cover title, description and status only", "Order writes cover note, tags and draft-order creation", "Draft order is not a completed checkout", "No Shopify Storefront cart or hosted checkout redirect", "Webhook-triggered workflows do not automatically send outbound WhatsApp messages", "Shopify Admin sync does not automatically populate the native Mini Store"]
    },
    {
      id: "payments",
      label: "Payment Gateway and Payment Link",
      setupDoc: "payments",
      workflowBlocks: ["payment_gateway", "payment_link"],
      rules: ["Payment Gateway uses the bot owner's own Razorpay or Stripe account.", "Gateway keys and webhook secrets remain in FlowBot Payment settings and are never exposed through MCP.", "Payment Gateway port 0 is paid; port 1 is failed/expired/cancelled.", "Payment Link shares a static URL and does not independently verify payment."]
    },
    {
      id: "ai_reply",
      label: "AI Reply and custom AI steps",
      setupDoc: "ai-features",
      workflowBlocks: ["ai_reply", "custom"],
      rules: ["AI Reply and custom AI steps are optional AI features; ordinary deterministic workflow execution does not require AI.", "Use the exact current config schema from get_block_details. Never invent or embed provider API keys.", "Keep secrets in the supported server-side/provider settings, never in generated flow text or publicly shared configs."]
    },
    {
      id: "whatsapp_channels",
      label: "WhatsApp provider channels",
      setupDoc: "go-live",
      supportedProviders: ["Meta WhatsApp Cloud API", "Twilio", "Green API", "Whapi.cloud", "Whinta"],
      rules: ["Provider capabilities differ; do not assume every provider supports every native interactive message type.", "FlowBot is currently WhatsApp-first. Instagram automation is not an available channel or MCP integration in this catalog."]
    }
  ];
}

module.exports = { pages, getBlockCatalog, getIntegrationCatalog, htmlToText };
