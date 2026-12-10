const test = require("node:test");
const assert = require("node:assert/strict");
const knowledge = require("../plugins/mcp/knowledge");
const catalog = require("../block-catalog");

test("MCP knowledge exposes current commerce, AI, payments and channel integration guides", () => {
  const integrations = knowledge.getIntegrationCatalog();
  assert.ok(integrations.some((item) => item.id === "shopify"));
  assert.ok(integrations.some((item) => item.id === "whatsapp_mini_store"));
  assert.ok(integrations.some((item) => item.id === "payments"));
  assert.ok(integrations.some((item) => item.id === "ai_shopping_assistant"));
  assert.ok(integrations.some((item) => item.id === "ai_takeover"));
  assert.ok(integrations.some((item) => item.id === "ai_reply"));
  assert.ok(integrations.some((item) => item.id === "whatsapp_channels"));
  const shopify = integrations.find((item) => item.id === "shopify");
  assert.ok(shopify.workflowBlocks.includes("shopify_list_products"));
  assert.match(shopify.simulator, /last synced product cache/i);
  const miniStore = integrations.find((item) => item.id === "whatsapp_mini_store");
  assert.ok(miniStore.workflowBlocks.includes("store_catalog"));
  assert.ok(miniStore.howItWorks.some((rule) => /Catalog capacity is plan-based: Free supports 3 products.*Starter supports 20.*Scale supports 100/i.test(rule)));
  const shopping = integrations.find((item) => item.id === "ai_shopping_assistant");
  assert.ok(shopping.workflowBlocks.includes("ai_shopping_assistant"));
  assert.match(shopping.howItWorks.join(" "), /FlowBot-managed Sarvam/i);
  assert.match(shopping.howItWorks.join(" "), /no global three-product recommendation cap/i);
  assert.match(shopping.howItWorks.join(" "), /Finish shopping; finishing routes directly to the Cart block/i);
});

test("MCP documentation search source includes Shopify Simulator guidance", () => {
  const pages = knowledge.pages();
  const mcp = pages.find((page) => page.slug === "mcp");
  assert.ok(mcp);
  assert.match(mcp.text, /get_flowbot_knowledge/i);
  assert.match(mcp.text, /validate_bot/i);
  const sidekick = pages.find((page) => page.slug === "sidekick");
  assert.ok(sidekick);
  assert.match(sidekick.text, /inactive draft/i);
  assert.match(sidekick.text, /live MCP/i);
  const shopify = pages.find((page) => page.slug === "shopify");
  assert.ok(shopify);
  assert.match(shopify.text, /structured product cards/i);
  assert.match(shopify.text, /list_shopify_stores/i);
});

test("MCP block catalog exposes Shopify blocks to clients", () => {
  const types = knowledge.getBlockCatalog().builtInTypes;
  assert.ok(types.includes("shopify_trigger"));
  assert.ok(types.includes("shopify_list_products"));
  assert.ok(types.includes("shopify_create_draft_order"));
  assert.ok(catalog.getBlock("store_catalog"));
});
