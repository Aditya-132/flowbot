"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const S=require("../ai-sales");
const types=require("../ai-employee-types");

test("the Sales block carries the Pro machinery, the original blocks still do not",()=>{
  assert.ok(types.isAiEmployee("ai_sales_employee"));
  assert.ok(types.isProEmployee("ai_sales_employee"), "owner loop, reminders and recall");
  assert.ok(types.isSalesEmployee("ai_sales_employee"));
  for (const old of ["ai_employee","ai_employee_sarvam"]) {
    assert.equal(types.isProEmployee(old), false, old + " must stay out of the owner loop");
    assert.equal(types.isSalesEmployee(old), false);
  }
  assert.equal(types.isSalesEmployee("ai_employee_pro"), false);
});

test("the playbook sells by understanding first, and refuses invented urgency",()=>{
  const p = S.SALES_PLAYBOOK;
  // SPIN, in the order the research found it works: situation, problem, cost, then fit.
  assert.match(p, /Understand first/i);
  assert.match(p, /problem behind it before naming any product/i);
  assert.match(p, /costing them/i);
  assert.match(p, /initiative/i);
  assert.match(p, /objection is information/i);
  assert.match(p, /ask for the sale/i);
  // The lines that keep this legal in India.
  assert.match(p, /Never say stock is low[\s\S]*unless that fact is written/i);
  assert.match(p, /NEVER invent a price, discount, stock level/i);
  assert.match(p, /When urgency is real/i);
  // It rides on every message, so its size is part of the contract.
  assert.ok(p.length <= 1400, `playbook grew to ${p.length} chars`);
});

test("the catalogue is read off the canvas, prices and stock included",()=>{
  const nodes = [
    { type: "welcome", config: { message: "hi" } },
    { type: "store_catalog", config: { currency: "₹", products: [
      { name: "Classic Watch", price: 1999, specifications: "Steel · Water resistant", stock: 3 },
      { name: "Leather Strap", price: 499, description: "Brown, 20mm" },
    ] } },
    { type: "product_card", config: { name: "Gift Box", price: "₹2,499", description: "Watch plus strap" } },
  ];
  const text = S.formatCatalog(nodes);
  assert.match(text, /Classic Watch · ₹1999 · Steel · Water resistant · stock: 3/);
  assert.match(text, /Leather Strap · ₹499 · Brown, 20mm/);
  assert.match(text, /Gift Box · ₹2,499/);
  // The heading is the licence boundary: these are the only quotable facts.
  assert.match(text, /only products, prices and stock you may quote/i);
  assert.equal(S.formatCatalog([{ type: "welcome", config: {} }]), "");
});

test("a catalogue too long to send asks the customer to narrow it down",()=>{
  const products = Array.from({ length: 30 }, (_, i) => ({ name: `Item ${i}`, price: 100 + i }));
  const text = S.formatCatalog([{ type: "store_catalog", config: { currency: "₹", products } }]);
  assert.match(text, /and 16 more — ask the customer to narrow it down/);
});

test("the selling layer stays inside its budget",()=>{
  const products = Array.from({ length: 40 }, (_, i) => ({
    name: `Product with a fairly long name ${i}`, price: 9999, specifications: "x".repeat(120), stock: i,
  }));
  const built = S.buildSalesContext([{ type: "store_catalog", config: { currency: "₹", products } }]);
  // Playbook plus the biggest catalogue it will ever send, on every message.
  assert.ok(built.length <= 2000, `selling layer was ${built.length} chars`);
  assert.match(built, /YOU SELL\./);
  // No catalogue on the canvas yet: the playbook still applies, with nothing to quote.
  const bare = S.buildSalesContext([]);
  assert.match(bare, /YOU SELL\./);
  assert.doesNotMatch(bare, /only products, prices and stock/i);
});

test("a photo asking for something similar is matched against the catalogue",()=>{
  const p = S.SALES_PLAYBOOK;
  assert.match(p, /Sent a photo and asked for something like it/i);
  assert.match(p, /colour, material/i);
  assert.match(p, /what matches and what differs/i);
  // The honest exits: nothing close, and never claiming stock it cannot see.
  assert.match(p, /If nothing is close, say so and ask one question/i);
  assert.match(p, /Never claim to stock something you cannot see/i);
  assert.ok(p.length <= 1400, `playbook grew to ${p.length} chars`);
});

test("a photo reaching a salesperson is read as a product brief",()=>{
  const t = S.SALES_IMAGE_TASK;
  assert.match(t, /match it to a catalogue/i);
  for (const attribute of ["colour", "material", "style", "brand", "price band"]) {
    assert.match(t, new RegExp(attribute, "i"), `should ask for ${attribute}`);
  }
  // A screenshot or a receipt must not be forced into sounding like a product.
  assert.match(t, /If it is not a product/i);
  assert.match(t, /Never guess a brand or a model number you cannot read/i);
});

test("the catalogue answers its own questions instead of escalating them",()=>{
  const nodes = [{ type: "store_catalog", config: { currency: "₹", products: [
    { name: "Classic Watch", price: 1999, specifications: "Steel case · brown leather strap", stock: 3 },
    { name: "Sport Watch", price: 2499, specifications: "Black silicone strap" },
  ] } }];
  // Found in production: these were answered perfectly from the catalogue and queued
  // for the owner as unanswered at the same time.
  assert.ok(S.searchCatalog(nodes, "classic watch kitne bache hain stock mein").length);
  assert.ok(S.searchCatalog(nodes, "sport watch ka price kya hai").length);
  // Genuinely unknown things must still reach the owner.
  assert.equal(S.searchCatalog(nodes, "warranty kitne saal ki hai").length, 0);
  assert.equal(S.searchCatalog(nodes, "service center Pune mein kahan hai").length, 0);
  // One vague word must not match a catalogue full of that word.
  assert.equal(S.searchCatalog(nodes, "do you sell watch accessories elsewhere").length, 0);
  assert.equal(S.searchCatalog([], "classic watch").length, 0);
});

const NATO = ["Alpha","Bravo","Charlie","Delta","Echo","Foxtrot","Golf","Hotel","India","Juliett","Kilo","Lima","Mike","November"];
const bigCatalogue = () => [{ type: "store_catalog", config: { currency: "₹", products: NATO.map((word, i) => ({
  name: `Cable-Knit Sweater ${word}`, price: 2499 + i, stock: 10 + i, specifications: "Merino wool · Cream · XS–XL",
})) } }];
// Only the lines under the catalogue header; the playbook above it uses "- " too.
const catalogueLines = (context) => context.split("WHAT YOU SELL")[1].split("\n").filter((line) => line.startsWith("- "));

test("a catalogue that does not fit is cut between products, never through one", () => {
  const context = S.buildSalesContext(bigCatalogue());
  const lines = catalogueLines(context);
  assert.ok(lines.length >= 5, `expected several products to fit, got ${lines.length}`);
  assert.ok(lines.length < NATO.length, "this fixture is meant to overflow the budget");
  for (const line of lines) assert.match(line, /^- Cable-Knit Sweater \w+ · ₹\d+ · Merino wool · Cream · XS–XL · stock: \d+$/);
  assert.match(context, /…and \d+ more — ask the customer to narrow it down\./);
  assert.ok(context.length <= 2000, `context is ${context.length} chars`);
});

test("the hidden products are still findable by name, so nothing is unanswerable", () => {
  const nodes = bigCatalogue();
  const context = S.buildSalesContext(nodes);
  assert.doesNotMatch(context, /November/, "the last product should be past the context budget");
  const hits = S.searchCatalog(nodes, "sweater november");
  assert.equal(hits.length, 1, "a direct question should find exactly that one");
  assert.match(hits[0], /November · ₹2512 · Merino wool · Cream · XS–XL · stock: 23/);
});

test("a catalogue small enough to fit carries no truncation note", () => {
  const nodes = [{ type: "store_catalog", config: { currency: "₹", products: [
    { name: "Tartan Scarf", price: 1299, stock: 40, specifications: "Lambswool" },
    { name: "Wool Beanie", price: 1199, stock: 35, specifications: "Cashmere" },
  ] } }];
  const context = S.buildSalesContext(nodes);
  assert.match(context, /Tartan Scarf/);
  assert.match(context, /Wool Beanie/);
  assert.doesNotMatch(context, /…and \d+ more/);
});

test("the sample spans every catalogue block, not just the first", () => {
  const block = (label, count) => ({ type: "store_catalog", config: { currency: "₹", products:
    Array.from({ length: count }, (_, i) => ({ name: `${label} Item ${i + 1}`, price: 1999 + i, stock: 5 + i, specifications: "Merino wool · S–XXL" })) } });
  const nodes = [block("Womenswear", 10), block("Menswear", 10), block("Gifting", 10)];
  const context = S.buildSalesContext(nodes);
  const shown = catalogueLines(context);
  assert.ok(shown.length < 30, "this fixture is meant to overflow the budget");
  for (const label of ["Womenswear", "Menswear", "Gifting"]) {
    assert.ok(shown.some((line) => line.includes(label)), `${label} never reached the model`);
  }
  assert.match(context, /…and \d+ more/);
});
