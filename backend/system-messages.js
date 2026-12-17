"use strict";

// The sentences FlowBot says on its own behalf — "Reply with a number", "Your cart is
// empty", "that doesn't look like an email". They were written into the engine in
// English, which quietly made every bot an English bot no matter what its blocks said.
// A shop in Pune whose whole flow is Hindi still told customers "Please reply with a
// number (e.g. 2)".
//
// Each one now has a key and an editable override stored on the flow. Defaults live
// here so an owner who clears a field gets the original back rather than silence.

const packs = require("./wording-packs");

const DEFAULTS = {
  // --- Menus and choices ---
  "menu.replyWithNumber": "Reply with a number.",
  "menu.notUnderstood": "Sorry, I didn't catch that.",
  "menu.needNumber": "Please reply with a number (e.g. 2).",
  "menu.chooseOption": "Choose an option",
  "menu.pickRecommended": "Please choose one of the recommended products by its number.",
  "rating.needOneToFive": "Please reply with a rating from 1 to 5.",

  // --- Collecting details ---
  "collect.invalidEmail": "That doesn't look like a valid email — please try again (e.g. name@example.com).",
  "collect.invalidPhone": "That doesn't look like a valid phone number — please send your full number with area code.",
  "collect.invalidPhoneAsk": "That doesn't look like a valid phone number — please send your full number.",
  "collect.invalidNumber": "Please reply with a number (e.g. 2).",

  // --- FAQ ---
  "faq.prompt": "What would you like to know?\nType 0 when you're done.",
  "faq.noAnswer": "I don't have an answer for that yet. Try another keyword, or type 0 to continue.",

  // --- Store and cart ---
  "cart.empty": "Your cart is empty.",
  "cart.title": "🛒 Your cart",
  "cart.emptyBasket": "🛒 Your cart is empty.",
  "cart.whatNext": "What would you like to do?",
  "cart.quantityBetween": "Quantity must be between 0 and 999.",
  "cart.noCartBlockItem": "Your item is saved in the cart. Add a Cart block to your flow to review and checkout.",
  "cart.noCartBlockItems": "Your items are saved, but this flow has no Cart block. Add a Cart block to finish shopping.",
  "cart.emptyBrowse": "🛒 Your cart is empty. Browse a Store Catalog to add products.",
  "cart.chooseAction": "Reply 1 to add items or 2 to generate your bill.",
  "cart.updateHowTo": "Reply with the item number, followed by the new quantity. Example: 2 3. Use 0 as quantity to remove.",
  "cart.quantityRange": "Enter a quantity from 0 to 999.",
  "cart.quantityOneTo999": "Please enter a valid quantity from 1 to 999.",
  "store.chooseAddMoreOrContinue": "Please choose Add more from this section or Continue.",
  "store.chooseFindCartFinish": "Please choose Find more products, View cart or Finish shopping.",
  "store.chooseAnotherProduct": "Choose another product using its Add to Cart option above.",
  "store.chooseCategory": "Choose a product category from your flow to continue shopping.",

  // --- Shopping assistant ---
  "shop.askWhatProduct": "Tell me what product you're looking for.",
  "shop.askTypeOrBudget": "I can help you find the right product. What type of product or budget do you have in mind?",
  "shop.anythingElse": "Sure! What else are you looking for?",

  // --- AI blocks ---
  "sales.showMore": "Want to see the other {count}?",
  "ai.hereToHelp": "I'm here to help. What would you like me to take care of?",
  "ai.tellMeMore": "Could you tell me a little more about what you'd like me to do?",
  "ai.noMatchingStep": "I couldn't match that request to a configured step. Could you tell me a little more?",

  // --- Setup problems the customer should not have to decode ---
  "error.noWelcomeBlock": "This bot has no Welcome block configured yet.",
  "error.handoverNotConfigured": "Human handover is not configured: add resolver name, country code and WhatsApp number.",
  "error.storeCatalogEmpty": "This Store Catalog has no products configured yet.",
  "error.noCatalogProducts": "I couldn't find any Store Catalog products in this flow yet. Add products to a Store Catalog block first.",
  "error.orderMenuInvalid": "This order menu has no valid products. Add at least one list with valid product prices in the block settings.",
  "error.invalidPrice": "This product has an invalid price. Please contact the store.",
  "error.mathNeedsNumbers": "Math operation needs two valid numbers. Check the values or variables in this block.",
};

// Grouped for the editor, so an owner translating a bot works through related
// sentences together instead of a flat wall of thirty.
const GROUPS = [
  { id: "menu", label: "Menus & choices", keys: ["menu.replyWithNumber", "menu.chooseOption", "menu.notUnderstood", "menu.needNumber", "menu.pickRecommended", "rating.needOneToFive"] },
  { id: "collect", label: "Collecting details", keys: ["collect.invalidEmail", "collect.invalidPhone", "collect.invalidPhoneAsk", "collect.invalidNumber"] },
  { id: "faq", label: "FAQ", keys: ["faq.prompt", "faq.noAnswer"] },
  { id: "store", label: "Store & cart", keys: ["cart.title", "cart.empty", "cart.emptyBasket", "cart.emptyBrowse", "cart.whatNext", "cart.quantityBetween", "cart.noCartBlockItem", "cart.noCartBlockItems", "cart.chooseAction", "cart.updateHowTo", "cart.quantityRange", "cart.quantityOneTo999", "store.chooseAddMoreOrContinue", "store.chooseFindCartFinish", "store.chooseAnotherProduct", "store.chooseCategory"] },
  { id: "shop", label: "Shopping assistant", keys: ["shop.askWhatProduct", "shop.askTypeOrBudget", "shop.anythingElse"] },
  { id: "ai", label: "AI blocks", keys: ["ai.hereToHelp", "ai.tellMeMore", "ai.noMatchingStep", "sales.showMore"] },
  { id: "error", label: "Setup problems", keys: ["error.noWelcomeBlock", "error.storeCatalogEmpty", "error.handoverNotConfigured", "error.noCatalogProducts", "error.orderMenuInvalid", "error.invalidPrice", "error.mathNeedsNumbers"] },
];

// Two rows can carry the same English sentence from two different places in a flow.
// A one-line note stops an owner translating one of them and wondering why the bot is
// still English in the other.
const HINTS = {
  "sales.showMore": "AI Sales Employee, when it named more products than fit in one message. {count} is how many are left.",
  "menu.needNumber": "When a Collect Number block gets something that is not a number.",
  "collect.invalidNumber": "When an Ask step set to \"number\" gets something that is not a number.",
  "collect.invalidPhone": "Collect Phone block.",
  "collect.invalidPhoneAsk": "Ask step set to \"phone\".",
  "cart.empty": "Cart block, when the customer tries to check out with nothing in it.",
  "cart.emptyBasket": "Heading of the cart summary itself when there is nothing in it.",
  "cart.emptyBrowse": "When a Cart block is reached and the cart was never filled.",
  "menu.chooseOption": "Stands in for a menu block that has no question of its own.",
};

const MAX_LENGTH = 400;

/**
 * Keep only known keys, trimmed and bounded. An empty value means "use what the
 * bot's language already says". `base` is that language's wording, so retyping a
 * line exactly as the pack has it is stored as no override at all.
 */
function sanitize(input, base) {
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input)) {
    if (!(key in DEFAULTS)) continue;
    const text = String(value == null ? "" : value).trim().slice(0, MAX_LENGTH);
    const current = (base && base[key]) || DEFAULTS[key];
    if (text && text !== current) out[key] = text;
  }
  return out;
}

/** What the bot says before the owner overrides anything: its language, then English. */
function baseFor(language) {
  return { ...DEFAULTS, ...packs.packFor(language) };
}

/**
 * A lookup for one flow: the owner's own line if they wrote one, else the line from
 * the language they picked, else English. A half-translated bot is half-translated,
 * never half-silent.
 */
function resolver(flow) {
  const language = packs.normalizeLanguage(flow?.language);
  const base = baseFor(language);
  const overrides = sanitize(flow?.systemMessages, base);
  return (key) => overrides[key] ?? base[key] ?? "";
}

module.exports = {
  DEFAULTS, GROUPS, HINTS, MAX_LENGTH,
  LANGUAGES: packs.LANGUAGES, DEFAULT_LANGUAGE: packs.DEFAULT_LANGUAGE,
  normalizeLanguage: packs.normalizeLanguage, packFor: packs.packFor,
  baseFor, sanitize, resolver,
};
