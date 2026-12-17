const test = require("node:test");
const assert = require("node:assert/strict");
const packs = require("../wording-packs");
const sys = require("../system-messages");
const { handleMessage } = require("../engine");

const KEYS = Object.keys(sys.DEFAULTS);
const TRANSLATED = packs.LANGUAGES.filter((lang) => lang.code !== packs.DEFAULT_LANGUAGE);

test("every language in the picker ships a complete pack", () => {
  assert.ok(TRANSLATED.length >= 8, "the picker should offer the languages FlowBot's shops sell in");
  for (const lang of TRANSLATED) {
    const pack = packs.PACKS[lang.code];
    assert.ok(pack, `${lang.code} is offered but has no pack`);
    const missing = KEYS.filter((key) => !String(pack[key] || "").trim());
    assert.deepEqual(missing, [], `${lang.code} is missing ${missing.length} lines`);
    const extra = Object.keys(pack).filter((key) => !(key in sys.DEFAULTS));
    assert.deepEqual(extra, [], `${lang.code} has lines for keys the engine never asks for`);
  }
});

test("no pack is accidentally still English", () => {
  for (const lang of TRANSLATED) {
    const same = KEYS.filter((key) => packs.PACKS[lang.code][key] === sys.DEFAULTS[key]);
    assert.deepEqual(same, [], `${lang.code} left ${same.length} lines in English`);
  }
});

// Mexican Spanish is its own pack precisely because it is not Peninsular Spanish.
test("the two Spanish packs differ where the shop floor differs", () => {
  assert.match(packs.PACKS["es-MX"]["collect.invalidPhoneAsk"], /celular/);
  assert.match(packs.PACKS.es["cart.empty"], /cesta/);
  assert.match(packs.PACKS["es-MX"]["cart.empty"], /carrito/);
});

// The engine reads the customer's reply with /\d+/. A pack that asks in Devanagari or
// Tamil numerals would get an answer the engine cannot parse.
test("packs ask for digits the engine can actually read", () => {
  const nonAsciiDigit = /[٠-٩۰-۹０-９०-९০-৯௦-௯]/;
  for (const lang of TRANSLATED) {
    for (const [key, text] of Object.entries(packs.PACKS[lang.code])) {
      assert.ok(!nonAsciiDigit.test(text), `${lang.code}/${key} uses non-ASCII digits: ${text}`);
    }
  }
});

test("block names stay in English so the owner can find them in the builder", () => {
  const mustKeepName = {
    "cart.noCartBlockItem": "Cart",
    "cart.emptyBrowse": "Store Catalog",
    "error.noWelcomeBlock": "Welcome",
    "error.noCatalogProducts": "Store Catalog",
  };
  for (const lang of TRANSLATED) {
    for (const [key, name] of Object.entries(mustKeepName)) {
      assert.match(packs.PACKS[lang.code][key], new RegExp(name), `${lang.code}/${key} should still name the ${name} block`);
    }
  }
});

test("an unknown, blank or missing language code means English", () => {
  assert.equal(packs.normalizeLanguage("klingon"), "en");
  assert.equal(packs.normalizeLanguage(""), "en");
  assert.equal(packs.normalizeLanguage(undefined), "en");
  assert.equal(packs.normalizeLanguage(" fr "), "fr");
  assert.equal(packs.normalizeLanguage("es-MX"), "es-MX");
  // Languages FlowBot used to ship fall back to English rather than to a missing pack.
  assert.equal(packs.normalizeLanguage("hi"), "en");
  assert.equal(packs.normalizeLanguage("ar"), "en");
  assert.deepEqual(packs.packFor("klingon"), {});
});

test("the owner's own line beats the pack, and the pack beats English", () => {
  const ask = sys.resolver({ language: "fr", systemMessages: { "cart.empty": "Votre panier est encore vide." } });
  assert.equal(ask("cart.empty"), "Votre panier est encore vide.");
  assert.equal(ask("menu.replyWithNumber"), packs.PACKS.fr["menu.replyWithNumber"]);
  assert.equal(sys.resolver({ language: "en" })("menu.replyWithNumber"), sys.DEFAULTS["menu.replyWithNumber"]);
});

test("retyping a line exactly as the language already has it is not stored as an override", () => {
  const base = sys.baseFor("ja");
  assert.deepEqual(sys.sanitize({ "cart.empty": packs.PACKS.ja["cart.empty"] }, base), {});
  // and the English default is not mistaken for the Japanese line
  assert.deepEqual(sys.sanitize({ "cart.empty": sys.DEFAULTS["cart.empty"] }, base), { "cart.empty": sys.DEFAULTS["cart.empty"] });
});

test("picking a language is enough — the bot answers in it with no editing at all", async () => {
  const flow = (language) => ({
    id: "lang-" + language,
    language,
    nodes: [
      { id: "w", type: "welcome", config: { message: "Namaste" } },
      { id: "m", type: "menu", config: { prompt: "Kya chahiye?", options: ["Products", "Support"] } },
      { id: "g", type: "goodbye", config: { message: "Dhanyavaad" } },
    ],
    edges: [{ from: "w", fromPort: 0, to: "m" }, { from: "m", fromPort: 0, to: "g" }, { from: "m", fromPort: 1, to: "g" }],
  });

  for (const code of ["fr", "ja", "pt-BR"]) {
    const session = { state: null, vars: {} };
    let replies = await handleMessage(flow(code), "hi", session);
    assert.match(replies.join("\n"), new RegExp(escape(packs.PACKS[code]["menu.replyWithNumber"])), `${code} menu prompt`);
    replies = await handleMessage(flow(code), "kuch bhi", session);
    assert.match(replies.join("\n"), new RegExp(escape(packs.PACKS[code]["menu.notUnderstood"])), `${code} retry line`);
    assert.doesNotMatch(replies.join("\n"), /Reply with a number|didn't catch that/, `${code} should not fall back to English`);
  }
  function escape(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
});
