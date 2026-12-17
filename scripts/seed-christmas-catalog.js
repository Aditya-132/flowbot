#!/usr/bin/env node
"use strict";

/**
 * Fills the Catalog page with the whole Aurelia & Co. Christmas line — the same 44
 * products the template puts on the canvas — so the AI Sales Employee has a real
 * product library to be tested against.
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
  // Women — Knitwear & Coats
  { name: "Noel Cable-Knit Sweater", price: "2499", stock: "18", description: "Merino · Cream · XS–XL. Our bestseller three winters running. Warm without the bulk.", image: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=600" },
  { name: "Aran Wool Cardigan — Oat", price: "3299", stock: "12", description: "Wool · Oat · XS–XL. Hand-framed in Ludhiana. Pockets deep enough for a phone and keys.", image: "https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=600" },
  { name: "Merino Turtleneck — Berry", price: "2199", stock: "22", description: "Merino · Berry · XS–XL. Thin enough to wear under a coat all day.", image: "https://images.unsplash.com/photo-1608030609295-a581b8f46672?w=600" },
  { name: "Chunky Knit Poncho — Grey", price: "2799", stock: "9", description: "Wool blend · One size. The thing you throw on over everything from December to February.", image: "https://images.unsplash.com/photo-1521223890158-f9f7c3d5d504?w=600" },
  { name: "Longline Puffer — Black", price: "4799", stock: "15", description: "Recycled fill · XS–XL. Knee-length and rated to 0°C. For the 6 AM train.", image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=600" },
  { name: "Quilted Jacket — Sage", price: "3999", stock: "11", description: "Cotton shell · XS–XL. Light enough for an Indian winter, smart enough for the office.", image: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=600" },
  { name: "Belted Wool Coat — Camel", price: "8999", stock: "6", description: "Wool · Camel · XS–L. Our most-photographed coat. Cut long, belted at the waist.", image: "https://images.unsplash.com/photo-1539533113208-f6df8cc8b543?w=600" },
  { name: "Faux-Fur Collar Coat", price: "5999", stock: "4", description: "Wool blend · S–XL. Detachable collar. Only a few land each winter.", image: "https://images.unsplash.com/photo-1578587018452-892bacefd3f2?w=600" },
  // Women — Party & Dresses
  { name: "Velvet Wrap Dress — Forest", price: "3799", stock: "9", description: "Velvet · Midi · XS–XL. Dinner-party dress that needs no ironing after a long drive.", image: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=600" },
  { name: "Satin Slip Skirt — Champagne", price: "2199", stock: "14", description: "Satin · Bias cut · XS–L. Pairs with the Noel sweater for a half-dressy lunch.", image: "https://images.unsplash.com/photo-1594633313593-bab3825d0caf?w=600" },
  { name: "Sequin Camisole — Midnight", price: "1799", stock: "16", description: "Hand-sewn · XS–XL. Under a blazer for the office party, on its own after.", image: "https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?w=600" },
  { name: "Tulle Midi Skirt — Blush", price: "2899", stock: "7", description: "Tulle · Blush · XS–L. Four layers, no scratch lining. Twirls properly.", image: "https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?w=600" },
  { name: "Lace Shift Dress — Wine", price: "3599", stock: "8", description: "Lace · Lined · XS–XL. Reaches the knee, sleeves to the elbow. Works for a church service too.", image: "https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=600" },
  { name: "Black Tie Jumpsuit", price: "4499", stock: "5", description: "Crepe · Black · XS–L. One piece, no fuss, pockets. Our stylists' own pick.", image: "https://images.unsplash.com/photo-1485462537746-965f33f7f6a7?w=600" },
  { name: "Satin Blazer — Emerald", price: "4299", stock: "6", description: "Satin · Emerald · XS–XL. Throw it over jeans and the evening is handled.", image: "https://images.unsplash.com/photo-1551163943-3f6a855d1153?w=600" },
  { name: "Metallic Pleated Skirt", price: "2699", stock: "10", description: "Pleated · Gold · XS–L. Catches every light in the room, packs flat for travel.", image: "https://images.unsplash.com/photo-1577900232427-18219b9166a0?w=600" },
  // Men — Knitwear & Shirts
  { name: "Fair Isle Crew Sweater", price: "2699", stock: "20", description: "Lambswool · Navy · S–XXL. The Christmas sweater that survives January.", image: "https://images.unsplash.com/photo-1614975059251-992f11792b9f?w=600" },
  { name: "Merino Roll Neck — Charcoal", price: "2899", stock: "13", description: "Merino · Grey · S–XXL. Dressy enough for dinner, soft enough to sleep in.", image: "https://images.unsplash.com/photo-1593030761757-71fae45fa0e7?w=600" },
  { name: "Lambswool V-Neck — Navy", price: "2399", stock: "19", description: "Lambswool · Navy · S–XXL. Over a shirt, under a coat. The safest thing we sell.", image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=600" },
  { name: "Shawl Collar Cardigan", price: "3799", stock: "8", description: "Wool blend · S–XXL. Heavy knit with horn buttons. Replaces a jacket indoors.", image: "https://images.unsplash.com/photo-1516762689617-e1cffcef479d?w=600" },
  { name: "Flannel Overshirt — Pine", price: "2299", stock: "17", description: "Cotton · Green · S–XXL. Shirt in the morning, jacket by evening.", image: "https://images.unsplash.com/photo-1588359348347-9bc6cbbb689e?w=600" },
  { name: "Corduroy Shirt — Rust", price: "2499", stock: "14", description: "Corduroy · Rust · S–XXL. 8-wale cord, washed soft before it ships.", image: "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=600" },
  { name: "Oxford Shirt — White", price: "1899", stock: "30", description: "Cotton · White · S–XXL. Button-down collar, holds a crease through a wedding.", image: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600" },
  { name: "Thermal Henley — Grey", price: "1599", stock: "26", description: "Waffle cotton · S–XXL. The layer nobody sees and everyone needs.", image: "https://images.unsplash.com/photo-1618354691373-d851c5c3a990?w=600" },
  // Men — Outerwear & Trousers
  { name: "Quilted Gilet — Olive", price: "3499", stock: "8", description: "Recycled fill · S–XXL. For relatives who insist on a walk after lunch.", image: "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=600" },
  { name: "Waxed Field Jacket", price: "6499", stock: "5", description: "Waxed cotton · S–XXL. Rewaxed free for life. Gets better every winter.", image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600" },
  { name: "Herringbone Overcoat", price: "7499", stock: "3", description: "Wool · S–XL. Our last three of the season — it does not restock until October.", image: "https://images.unsplash.com/photo-1610652492500-ded49ceeb378?w=600" },
  { name: "Shearling Trucker Jacket", price: "9999", stock: "2", description: "Suede · S–XL. Two left. The one thing in here that outlives the decade.", image: "https://images.unsplash.com/photo-1520975954732-35dd22299614?w=600" },
  { name: "Wool Trousers — Charcoal", price: "3299", stock: "12", description: "Wool · 30–40 in. Flat front, unfinished hem — we hem free in store.", image: "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=600" },
  { name: "Selvedge Denim — Indigo", price: "3899", stock: "16", description: "14 oz selvedge · 30–38 in. Raw. Fades to your own shape by next Christmas.", image: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=600" },
  // Gifting & Accessories
  { name: "Tartan Wool Scarf — Red", price: "1299", stock: "40", description: "Lambswool · 180×30 cm. Classic red tartan. The safest gift on this list.", image: "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?w=600" },
  { name: "Cashmere Beanie — Black", price: "1199", stock: "35", description: "Cashmere · One size. Small box, big reaction.", image: "https://images.unsplash.com/photo-1576871337632-b9aef4c17ab9?w=600" },
  { name: "Lambswool Gloves", price: "1099", stock: "24", description: "Lambswool · One size. Touchscreen fingertips. Nobody buys these for themselves.", image: "https://images.unsplash.com/photo-1545194445-dddb8f4487c6?w=600" },
  { name: "Leather Card Holder", price: "1599", stock: "28", description: "Leather · 6 slots. Free initials stamped on it until the 22nd.", image: "https://images.unsplash.com/photo-1627123424574-724758594e93?w=600" },
  { name: "Monogram Tote — Natural", price: "1499", stock: "19", description: "Canvas · 40×35 cm. Heavy canvas with free initials, ready the same day.", image: "https://images.unsplash.com/photo-1544816155-12df9643f363?w=600" },
  { name: "Wool Socks — Box of 3", price: "899", stock: "50", description: "Merino · UK 6–11. The gift that gets worn every day of January.", image: "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?w=600" },
  { name: "Pearl Drop Earrings", price: "999", stock: "33", description: "Pearl · Gold plated. Under ₹1,000 and still feels like a real present.", image: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?w=600" },
  { name: "Silk Scrunchie Set of 3", price: "799", stock: "44", description: "Silk · Gift boxed. The stocking filler that never comes back.", image: "https://images.unsplash.com/photo-1522338242992-e1a54906a8da?w=600" },
  // Home & Kids
  { name: "Snowfall Pyjama Set", price: "1899", stock: "26", description: "Cotton · S–XXL. Christmas-morning pyjamas, sized generously.", image: "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=600" },
  { name: "Quilted Slippers — Berry", price: "1099", stock: "22", description: "Memory foam · UK 3–8. What everyone actually wears on Boxing Day.", image: "https://images.unsplash.com/photo-1595341888016-a392ef81b7de?w=600" },
  { name: "Wool Throw Blanket", price: "3499", stock: "13", description: "Lambswool · 130×170 cm. Big enough for two on one sofa.", image: "https://images.unsplash.com/photo-1600166898405-da9535204843?w=600" },
  { name: "Scented Candle — Spiced Orange", price: "1299", stock: "30", description: "Soy wax · 45 hours. Smells like the week before Christmas.", image: "https://images.unsplash.com/photo-1603006905003-be475563bc59?w=600" },
  { name: "Kids Fair Isle Jumper", price: "1699", stock: "18", description: "Lambswool · 2–10 yrs. Matches the adult Fair Isle, for the annual photo.", image: "https://images.unsplash.com/photo-1519278409-1f56fdda7fe5?w=600" },
  { name: "Kids Reindeer Pyjamas", price: "1299", stock: "21", description: "Cotton · 2–10 yrs. Glow-in-the-dark antlers. Tested by our own children.", image: "https://images.unsplash.com/photo-1503944583220-79d8926ad5e2?w=600" },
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
