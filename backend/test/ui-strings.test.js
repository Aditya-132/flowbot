const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

// The site's interface catalogue lives in the frontend, but nothing over there runs
// tests, and a table that quietly loses a key ships a half-English screen. ui-strings.js
// imports nothing, so it loads here cleanly.
const load = () => import(pathToFileURL(path.join(__dirname, "..", "..", "frontend", "src", "ui-strings.js")).href);

test("every interface language covers the same strings", async () => {
  const { UI_STRINGS } = await load();
  const codes = Object.keys(UI_STRINGS);
  assert.ok(codes.length >= 9, `expected a table per language, found ${codes.length}`);
  const expected = Object.keys(UI_STRINGS.es);
  assert.ok(expected.length > 90, "the catalogue should cover the whole shell");
  for (const code of codes) {
    const missing = expected.filter((key) => !String(UI_STRINGS[code][key] || "").trim());
    assert.deepEqual(missing, [], `${code} is missing ${missing.length} interface strings`);
  }
});

test("no interface string was left as its English source", async () => {
  const { UI_STRINGS } = await load();
  // Brand and product names are deliberately the same everywhere.
  const keepsEnglish = new Set(["Columbus Leads", "Data", "Analytics", "💻 Code", "🎨 Design", "Orders", "Catalog", "Workspace", "Open page", "LIVE", "DRAFT"]);
  for (const [code, table] of Object.entries(UI_STRINGS)) {
    const untouched = Object.entries(table)
      .filter(([key, value]) => value === key && !keepsEnglish.has(key))
      .map(([key]) => key);
    assert.deepEqual(untouched, [], `${code} left ${untouched.length} strings in English`);
  }
});

test("placeholders survive translation", async () => {
  const { UI_STRINGS } = await load();
  for (const [code, table] of Object.entries(UI_STRINGS)) {
    const line = table["Bot now answers in {lang}."];
    assert.match(line, /\{lang\}/, `${code} dropped the {lang} placeholder`);
  }
});
