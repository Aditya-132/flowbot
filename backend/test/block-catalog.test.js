const test = require("node:test");
const assert = require("node:assert/strict");
const catalog = require("../block-catalog");
const assistant = require("../assistant");

test("catalog covers every frontend built-in block and custom block", () => {
  assert.equal(catalog.BLOCKS.length, 68);
  assert.equal(new Set(catalog.BLOCKS.map((block) => block[0])).size, catalog.BLOCKS.length);
  assert.deepEqual(catalog.getBlock("catalog").configFields, ["title", "items"], "the existing Catalog block stays unchanged");
  assert.deepEqual(catalog.getBlock("store_catalog").configFields, ["title", "currency", "products"]);
  assert.deepEqual(catalog.getBlock("ai_shopping_assistant").configFields, ["greeting", "context"]);
  for (const [type, label, description, fields] of catalog.BLOCKS) {
    assert.ok(label, type + " has a label");
    assert.ok(description, type + " has a description");
    assert.ok(Array.isArray(fields), type + " has config fields");
    assert.ok(assistant.ALLOWED_TYPES.has(type), type + " is allowed by AI Builder");
  }
});

test("resolver handover is available with exact config and terminal output rule", () => {
  const block = catalog.getBlock("human_handoff_resolver");
  assert.equal(block.label, "Human Handover (Resolver)");
  assert.deepEqual(block.configFields, ["resolverName", "countryCode", "phone", "message"]);
  assert.equal(catalog.outputCount("human_handoff_resolver"), 0);
  assert.equal(assistant.ALLOWED_TYPES.has("human_handoff_resolver"), true);
});

test("output port counts follow configured branch options", () => {
  assert.equal(catalog.outputCount("menu", { options: ["A", "B", "C"] }), 3);
  assert.equal(catalog.outputCount("interactive_list", { options: ["A", "B"] }), 2);
  assert.equal(catalog.outputCount("order_billing"), 1);
  assert.equal(catalog.outputCount("global_variables"), 1);
  assert.equal(catalog.outputCount("store_catalog"), 1);
  assert.equal(catalog.outputCount("cart"), 1);
  assert.equal(catalog.outputCount("math_operations"), 1);
  assert.equal(catalog.outputCount("business_hours"), 2);
  assert.equal(catalog.outputCount("csat"), 5);
  assert.equal(catalog.outputCount("goodbye"), 0);
  assert.equal(catalog.outputCount("custom", { steps: [{ kind: "choice", options: ["A", "B"] }] }), 2);
});

test("block search returns matching type and capability", () => {
  assert.ok(catalog.searchBlocks("resolver ticket").some((block) => block.type === "human_handoff_resolver"));
  assert.ok(catalog.searchBlocks("HTTP API").some((block) => block.type === "http_request"));
});

test("Shopify workflow blocks are part of the canonical MCP and AI Builder catalog", () => {
  const types = [
    "shopify_trigger", "shopify_action", "shopify_list_products", "shopify_search_products",
    "shopify_get_product", "shopify_get_inventory", "shopify_create_product", "shopify_update_product",
    "shopify_list_orders", "shopify_get_order", "shopify_update_order", "shopify_add_order_tags",
    "shopify_create_draft_order"
  ];
  for (const type of types) {
    const block = catalog.getBlock(type);
    assert.ok(block, type + " is discoverable");
    assert.equal(assistant.ALLOWED_TYPES.has(type), true, type + " is allowed by AI Builder");
    assert.equal(block.outputs, type === "shopify_trigger" ? 1 : 2);
  }
  assert.deepEqual(catalog.getBlock("shopify_list_products").configFields,
    ["shop", "action", "saveAs", "errorMessage"]);
  assert.ok(catalog.PORT_RULES.some((rule) => rule.includes("Shopify action nodes")));
});
