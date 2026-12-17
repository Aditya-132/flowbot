#!/usr/bin/env node
"use strict";

/**
 * Fills the Catalog page with the Aurelia & Co. Christmas line, so the AI Sales
 * Employee has a real product library to be tested against.
 *
 *   node scripts/seed-christmas-catalog.js --token <your token> [--api https://flochatbot.com]
 *
 * The token is the one your browser already holds: open FlowBot, then in the
 * console run  localStorage.getItem("flowbot_token")
 *
 * Products are matched by name, so running it twice updates rather than duplicates.
 * Pass --clear to remove every product whose name is in this list and stop.
 */

const PRODUCTS = [
  // Women — the Christmas Edit
  { name: "Noel Cable-Knit Sweater", price: "2499", stock: "18", description: "Merino wool, cream, XS–XL. Warm without the bulk — the one everyone photographs on Christmas morning.", image: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=600" },
  { name: "Velvet Wrap Dress — Forest", price: "3799", stock: "9", description: "Crushed velvet midi, XS–XL. Dinner-party dress that needs no ironing after a long drive home.", image: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=600" },
  { name: "Tartan Wool Scarf", price: "1299", stock: "40", description: "Lambswool, 180×30 cm, classic red tartan. The safest gift on this list.", image: "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?w=600" },
  { name: "Satin Slip Skirt — Champagne", price: "2199", stock: "14", description: "Bias-cut satin, XS–L. Pairs with the Noel sweater for a half-dressy Christmas lunch.", image: "https://images.unsplash.com/photo-1583496661160-fb5886a13d77?w=600" },
  { name: "Faux-Fur Collar Coat", price: "5999", stock: "4", description: "Wool blend with a detachable collar, S–XL. Our warmest coat; only a few land each winter.", image: "https://images.unsplash.com/photo-1539533113208-f6df8cc8b543?w=600" },
  { name: "Snowfall Pyjama Set", price: "1899", stock: "26", description: "Brushed cotton, S–XXL. Christmas-morning pyjamas, sized generously.", image: "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=600" },
  { name: "Pearl Drop Earrings", price: "999", stock: "33", description: "Freshwater pearl on gold plate. Under ₹1,000 and still feels like a real present.", image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=600" },
  { name: "Ribbed Knit Co-ord — Oat", price: "3299", stock: "11", description: "Top and wide-leg trousers, XS–L. The travel outfit for going home for Christmas.", image: "https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=600" },
  { name: "Sequin Camisole — Midnight", price: "1799", stock: "16", description: "Hand-sewn sequins, XS–XL. Under a blazer for the office party, on its own after.", image: "https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=600" },
  { name: "Quilted Slippers — Berry", price: "1099", stock: "22", description: "Memory-foam sole, UK 3–8. What everyone actually wears on Boxing Day.", image: "https://images.unsplash.com/photo-1595341888016-a392ef81b7de?w=600" },

  // Men — the Christmas Edit
  { name: "Fair Isle Crew Sweater", price: "2699", stock: "20", description: "Lambswool, navy, S–XXL. The Christmas sweater that survives January.", image: "https://images.unsplash.com/photo-1614975059251-992f11792b9f?w=600" },
  { name: "Flannel Overshirt — Pine", price: "2299", stock: "17", description: "Brushed cotton, S–XXL. Shirt in the morning, jacket by evening.", image: "https://images.unsplash.com/photo-1588359348347-9bc6cbbb689e?w=600" },
  { name: "Merino Roll Neck — Charcoal", price: "2899", stock: "13", description: "Merino wool, S–XXL. Dressy enough for dinner, soft enough to sleep in.", image: "https://images.unsplash.com/photo-1608030609295-a581b8f46672?w=600" },
  { name: "Quilted Gilet — Olive", price: "3499", stock: "8", description: "Recycled fill, S–XXL. For relatives who insist on a walk after lunch.", image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=600" },
  { name: "Cashmere-Blend Beanie", price: "1199", stock: "35", description: "Cashmere blend, one size. Small box, big reaction.", image: "https://images.unsplash.com/photo-1576871337632-b9aef4c17ab9?w=600" },
  { name: "Leather Card Holder", price: "1599", stock: "28", description: "Full-grain leather, six slots. Free initials stamped on it until the 22nd.", image: "https://images.unsplash.com/photo-1627123424574-724758594e93?w=600" },
  { name: "Wool Dress Socks — Box of 3", price: "899", stock: "50", description: "Merino blend, UK 6–11. The gift that gets worn every day of January.", image: "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?w=600" },
  { name: "Herringbone Overcoat", price: "7499", stock: "3", description: "Wool herringbone, S–XL. Our last three of the season.", image: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=600" },
  { name: "Suede Chelsea Boots", price: "4999", stock: "7", description: "Water-repellent suede, UK 6–11. Holds up to a wet Christmas Eve.", image: "https://images.unsplash.com/photo-1605812860427-4024433a70fd?w=600" },
  { name: "Lambswool Gloves", price: "1099", stock: "24", description: "Touchscreen fingertips, one size. Nobody buys these for themselves.", image: "https://images.unsplash.com/photo-1545194445-dddb8f4487c6?w=600" },

  // Gifting — the under-₹1,500 table by the till
  { name: "Christmas Gift Card — ₹2,000", price: "2000", stock: "", description: "Delivered on WhatsApp instantly, spends like cash, never expires.", image: "https://images.unsplash.com/photo-1513201099705-a9746e1e201f?w=600" },
  { name: "Scented Candle — Spiced Orange", price: "1299", stock: "30", description: "45-hour burn. Smells like the week before Christmas.", image: "https://images.unsplash.com/photo-1602874801006-e26c4c5b5e8a?w=600" },
  { name: "Monogram Tote — Natural", price: "1499", stock: "19", description: "Heavy canvas with free initials. Ready the same day until the 22nd.", image: "https://images.unsplash.com/photo-1544816155-12df9643f363?w=600" },
  { name: "Silk Hair Scrunchie Set", price: "799", stock: "44", description: "Three in gift packaging. The stocking filler that never comes back.", image: "https://images.unsplash.com/photo-1522338242992-e1a54906a8da?w=600" },
];

function arg(name, fallback = "") {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

const API = (arg("api", process.env.FLOWBOT_API || "https://flochatbot.com")).replace(/\/$/, "");
const TOKEN = arg("token", process.env.FLOWBOT_TOKEN || "");
const CLEAR = process.argv.includes("--clear");

async function call(path, method = "GET", body) {
  const res = await fetch(API + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json.error || json.raw || ""}`);
  return json;
}

(async () => {
  if (!TOKEN) {
    console.error("Need a token: --token <token>, or FLOWBOT_TOKEN in the environment.");
    console.error('Get it from the browser console on FlowBot: localStorage.getItem("flowbot_token")');
    process.exit(1);
  }

  const { products: existing = [], limit } = await call("/api/catalog/products");
  const byName = new Map(existing.map((p) => [p.name, p]));

  if (CLEAR) {
    let gone = 0;
    for (const product of PRODUCTS) {
      const found = byName.get(product.name);
      if (!found) continue;
      await call(`/api/catalog/products/${found.id}`, "DELETE");
      gone++;
    }
    console.log(`Removed ${gone} Aurelia products. ${existing.length - gone} left in your catalog.`);
    return;
  }

  const room = limit - existing.length + PRODUCTS.filter((p) => byName.has(p.name)).length;
  if (room < PRODUCTS.length) {
    console.error(`Your plan holds ${limit} products and ${existing.length} are already there.`);
    console.error(`This seed needs room for ${PRODUCTS.length}. Remove some first, or run with --clear to undo a previous run.`);
    process.exit(1);
  }

  let added = 0, updated = 0;
  for (const product of PRODUCTS) {
    const body = { ...product, currency: "₹" };
    const found = byName.get(product.name);
    if (found) { await call(`/api/catalog/products/${found.id}`, "PUT", body); updated++; }
    else { await call("/api/catalog/products", "POST", body); added++; }
    process.stdout.write(`\r  ${added + updated}/${PRODUCTS.length} products…`);
  }
  console.log(`\nCatalog ready: ${added} added, ${updated} updated, ${limit - existing.length - added} slots left.`);
  console.log("Open Catalog in the sidebar to see them, or load the 🎄 Aurelia & Co. Christmas Store template to test the AI Sales Employee.");
})().catch((error) => {
  console.error("\n" + error.message);
  process.exit(1);
});
