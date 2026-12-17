"use strict";

// The selling layer for the AI Sales Employee block.
//
// Built from what the research actually found, not from sales-floor folklore:
//
//   Rackham's analysis of 35,000 calls (SPIN Selling) — top performers ask about the
//   customer's situation and problem before saying anything about the product, and ask
//   roughly four times as many implication questions as average performers. Aggressive
//   closing lifts small impulse sales and measurably hurts considered ones.
//
//   Cialdini's influence principles — reciprocity, social proof, authority, liking,
//   commitment, scarcity — are descriptions of how people decide, not licence to
//   fabricate the inputs. Every one of them inverts into damage when the underlying
//   fact is invented, which is why each instruction below is tied to something real.
//
// On urgency specifically: claiming stock is lower than it is, or inventing a deadline,
// is "false urgency" — named as a prohibited dark pattern in India's CCPA Guidelines
// for Prevention and Regulation of Dark Patterns, 2023, and an unfair trade practice
// under the Consumer Protection Act, 2019. The liability lands on the business running
// the bot. So this employee may press hard on urgency that is true — a real deadline,
// a real stock count, a slot that is genuinely filling — and may never manufacture one.

// Written tight on purpose: this rides on every single message, so each line has to
// earn its tokens. The reasoning behind the rules lives in the comment above, where it
// costs nothing. ~200 tokens, against ~490 for the first draft that said the same things
// in prose.
const SALES_PLAYBOOK = [
  "YOU SELL. Understand first, recommend, then ask for the sale.",
  "- Ask about their situation and the problem behind it before naming a product.",
  "  Name what it is costing them — that moves people, feature lists do not.",
  "- One question per message. Recommend one thing, not the catalogue.",
  "- Take the initiative: propose the next step or the add-on.",
  "- An objection is information: ask what is behind it, answer, move on.",
  "  Price objections are usually value or trust objections.",
  "- Once it fits, ask for the sale plainly. Then stop pushing.",
  "- Sent a photo and asked for something like it? Match its type, colour, material,",
  "  style and price band against what you sell. Name the closest one or two and say",
  "  what matches and what differs. If nothing is close, say so and ask one question",
  "  that narrows it. Never claim to stock something you cannot see in your list.",
  "Never list products as text — name up to five; photos are attached for you, so",
  "never paste an image link. More than five? Ask before showing the rest.",
  "NEVER invent a price, discount, stock level, delivery time, deadline, review or",
  "rating. Never say stock is low or an offer ends unless that fact is written in your",
  "business information — invented urgency is illegal and customers check.",
  "When urgency is real (a stated stock count, a dated offer, a filling slot), say the",
  "real number and why it matters. If you do not know, offer to find out.",
].join("\n");

// What a salesperson needs out of a photo is not a description of the scene — it is
// the handful of attributes that decide whether anything in the catalogue is close.
const SALES_IMAGE_TASK = [
  "Identify the product in this photo for a salesperson who must match it to a catalogue.",
  "Give: what the item is, its colour, material, style, any visible brand or model text,",
  "size or quantity if shown, and roughly what price band it looks like.",
  "If it is not a product — a screenshot, a receipt, a damaged item, a person — say what",
  "it actually is instead. Never guess a brand or a model number you cannot read.",
].join(" ");

const clip = (value, max) => {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
};

const CATALOG_TYPES = new Set(["store_catalog", "catalog", "product_card", "product_search"]);

/**
 * What this bot actually sells, read off the canvas rather than asked for twice.
 *
 * Only facts the owner put in a block reach the prompt — which is what keeps the
 * urgency rules above enforceable: the employee can only cite a stock count or a
 * price that exists here.
 */
function formatCatalog(nodes, { maxItems = 14, maxChars = 900, exclude = [] } = {}) {
  const skip = new Set(exclude);
  const groups = [];
  for (const node of nodes || []) {
    if (!node || !CATALOG_TYPES.has(node.type)) continue;
    const items = [];
    groups.push(items);
    const c = node.config || {};
    const currency = String(c.currency || "").trim();
    const price = (value) => {
      const text = clip(value, 24);
      if (!text) return "";
      return currency && !/[₹$€£]/.test(text) ? `${currency}${text}` : text;
    };
    if (node.type === "product_card") {
      items.push([clip(c.name, 48), price(c.price), clip(c.description, 60)].filter(Boolean).join(" · "));
      continue;
    }
    for (const product of [...(c.products || []), ...(c.items || [])]) {
      if (!product) continue;
      const parts = [
        clip(product.name, 48),
        price(product.price),
        clip(product.specifications || product.description, 60),
      ];
      // Stock is the one fact that licenses urgency, so it is carried through verbatim.
      if (product.stock != null && String(product.stock).trim() !== "") parts.push(`stock: ${clip(product.stock, 12)}`);
      const line = parts.filter(Boolean).join(" · ");
      if (line) items.push(line);
    }
  }
  // Take one from each block in turn. A shop with a block per department would
  // otherwise spend the whole budget inside the first one, and a customer asking
  // for menswear would be answered from a list that is entirely womenswear.
  const items = [];
  for (let depth = 0; groups.some((group) => group.length > depth); depth++) {
    for (const group of groups) if (group[depth] && !skip.has(group[depth])) items.push(group[depth]);
  }
  if (!items.length) return "";
  const header = "WHAT YOU SELL (the only products, prices and stock you may quote):";
  const lines = [header];
  let used = header.length;
  let shown = 0;
  // Cut between products, never through one: half a line reads as a real product with
  // a mangled price, and the block's whole promise is that it quotes only what it was
  // given. What did not fit is announced, so it asks instead of claiming that is all.
  for (const item of items.slice(0, maxItems)) {
    const line = `- ${item}`;
    if (used + line.length + 1 > maxChars) break;
    lines.push(line);
    used += line.length + 1;
    shown++;
  }
  if (!shown) return "";
  const hidden = items.length - shown;
  if (hidden > 0) {
    const note = `…and ${hidden} more — ask the customer to narrow it down.`;
    if (used + note.length + 1 > maxChars) lines.pop();   // trade the last product for the warning
    lines.push(note);
  }
  return lines.join("\n");
}

/**
 * Catalogue lines matching a customer's question.
 *
 * The catalogue reaches the model through the selling layer, not through the knowledge
 * search — so without this, "how many Classic Watches are left?" was answered perfectly
 * from the catalogue and queued for the owner as unanswered at the same time. The
 * Learning Center filled with questions the employee had already handled.
 */
// Words that say nothing about a product. "Can you show me some shirts for my dad"
// is a question about shirts; everything else in it is grammar.
const SEARCH_NOISE = new Set([
  "can", "you", "your", "our", "the", "and", "for", "with", "that", "this", "there",
  "have", "has", "any", "some", "something", "anything", "show", "see", "look",
  "looking", "find", "get", "give", "tell", "want", "need", "like", "would", "could",
  "please", "about", "from", "what", "which", "who", "how", "are", "its", "they",
  "sell", "sells", "selling", "stock", "available", "there",
  "them", "him", "her", "his", "she", "mine", "ours", "yours", "more", "most", "very",
  "just", "also", "but", "not", "one", "two", "all", "men", "women", "mens", "womens",
  // who it is for, and how much — true of the shopper, not of any product
  "dad", "dads", "father", "mum", "mom", "mother", "papa", "wife", "husband", "son",
  "daughter", "brother", "sister", "friend", "gift", "gifts", "present", "christmas",
  "xmas", "budget", "under", "over", "around", "rupees", "something",
]);

/** "shirts" and "boxes" should find "Shirt" and "Box". */
function searchForms(word) {
  const forms = [word];
  if (word.length > 4 && word.endsWith("es")) forms.push(word.slice(0, -2));
  if (word.length > 3 && word.endsWith("s")) forms.push(word.slice(0, -1));
  return forms;
}

/**
 * Catalogue lines matching a customer's question.
 *
 * Strict by default, which is what deciding whether to trouble the owner needs: two
 * matching words, so "do you sell watch accessories elsewhere" does not get answered
 * by a catalogue full of watches.
 *
 * `broad` is for feeding the employee its own range, where missing a product is the
 * expensive mistake — "can you show me some shirts" should find the shirts. One word
 * counts there if it is what the thing is called, and only the best-matching tier
 * comes back, so "sweater november" returns November rather than every sweater.
 */
function searchCatalog(nodes, query, { maxHits = 4, broad = false } = {}) {
  const text = String(query || "").toLowerCase();
  const all = text.match(/[a-z0-9]{3,}/g) || [];
  const words = all.filter((word) => !SEARCH_NOISE.has(word));
  if (!words.length) return [];
  const lines = formatCatalog(nodes, { maxItems: 500, maxChars: 60000 }).split("\n").slice(1);
  const scored = [];
  for (const line of lines) {
    if (line.startsWith("…")) continue;
    const haystack = line.toLowerCase();
    const name = haystack.split(" · ")[0];
    const matched = words.filter((word) => searchForms(word).some((form) => haystack.includes(form))).length;
    if (!matched) continue;
    const named = words.some((word) => searchForms(word).some((form) => name.includes(form)));
    const enough = broad ? (matched >= 2 || named) : (matched >= 2 || words.length === 1);
    if (enough) scored.push({ line: line.replace(/^- /, ""), matched });
  }
  if (!scored.length) return [];
  if (broad) {
    const best = Math.max(...scored.map((hit) => hit.matched));
    return scored.filter((hit) => hit.matched === best).slice(0, maxHits).map((hit) => hit.line);
  }
  return scored.slice(0, maxHits).map((hit) => hit.line);
}


/**
 * The products a reply actually names, so the engine can attach their photos.
 *
 * The model never gets to write an image URL — it would invent one. It names
 * products, and the catalogue it was given says what those look like. Everything
 * it named comes back; the caller decides how many go out this turn.
 */
function productImages(nodes, text, { max = 5 } = {}) {
  const haystack = normalizeForMatch(text);
  if (!haystack) return [];
  const found = [];
  const seen = new Set();
  for (const node of nodes || []) {
    if (!node || !CATALOG_TYPES.has(node.type)) continue;
    const c = node.config || {};
    const currency = String(c.currency || "₹").trim();
    const list = node.type === "product_card" ? [c] : [...(c.products || []), ...(c.items || [])];
    for (const [index, product] of list.entries()) {
      const name = String(product?.name || "").trim();
      const image = String(product?.image || "").trim();
      if (!name || !/^https:\/\//i.test(image) || seen.has(image)) continue;
      // Match on the name as written, and on the part before a colour suffix:
      // a reply saying "the Quilted Gilet" still means "Quilted Gilet — Olive".
      const base = name.split(/[—–-]/)[0].trim();
      const candidates = [name, base.split(/\s+/).length >= 2 ? base : ""].filter((value) => value.length >= 8);
      const at = candidates
        .map((value) => haystack.indexOf(normalizeForMatch(value)))
        .filter((position) => position >= 0)
        .sort((a, b) => a - b)[0];
      if (at === undefined) continue;
      seen.add(image);
      const price = Number(product.price);
      found.push({
        at,
        name,
        image,
        // The same key the Store Catalog block uses, so a product added from a
        // sales chat and one added from the mini-store land in the same cart line.
        key: `${node.id}:${index}`,
        price: Number.isFinite(price) ? price : null,
        currency: currency || "₹",
        specifications: String(product.specifications || ""),
        description: String(product.description || ""),
        caption: [name, product.price != null && String(product.price).trim() ? `${currency}${String(product.price).trim()}` : "",
          clip(product.specifications || product.description, 90)].filter(Boolean).join(" · "),
      });
    }
  }
  // Catalogue order is an accident of how the owner typed their blocks. The customer
  // is reading a reply, so the cards follow the reply.
  found.sort((a, b) => a.at - b.at);
  return max ? found.slice(0, max) : found;
}

/** Does this text name that product, allowing for punctuation and a colour suffix? */
function mentions(text, name) {
  const haystack = normalizeForMatch(text);
  const full = String(name || "").trim();
  const base = full.split(/[—–-]/)[0].trim();
  return [full, base.split(/\s+/).length >= 2 ? base : ""]
    .filter((value) => value.length >= 8)
    .some((value) => haystack.includes(normalizeForMatch(value)));
}

/** Punctuation and spacing vary between the catalogue and a model's prose. */
function normalizeForMatch(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}



/**
 * Splits a reply into the words that go before the cards, a line of its own for each
 * product, and whatever closes the message.
 *
 * A customer reading five products in one paragraph and then five photographs has to
 * match them up themselves. Card, then the line about that card, reads the way a shop
 * assistant talks: here is this one, and here is why.
 */
function splitForCards(text, products) {
  const lines = String(text || "").split("\n");
  const used = new Set();
  const blurbs = new Map();
  lines.forEach((line, index) => {
    const haystack = normalizeForMatch(line);
    if (!haystack) return;
    for (const product of products) {
      if (blurbs.has(product.name)) continue;
      const base = product.name.split(/[—–-]/)[0].trim();
      const names = [product.name, base.split(/\s+/).length >= 2 ? base : ""].filter((value) => value.length >= 8);
      if (!names.some((value) => haystack.includes(normalizeForMatch(value)))) continue;
      blurbs.set(product.name, { index, text: trimBlurb(line, [product.name, base]) });
      used.add(index);
      break;
    }
  });
  const positions = [...used];
  const first = positions.length ? Math.min(...positions) : lines.length;
  const last = positions.length ? Math.max(...positions) : -1;
  const join = (part) => part.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    intro: join(lines.slice(0, first)),
    outro: join(lines.slice(last + 1)),
    blurb: (name) => (blurbs.get(name)?.text || ""),
  };
}

/** The card already shows the name and price; the line should add what they do not. */
function trimBlurb(line, names) {
  let out = String(line || "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")      // list markers
    .trim();
  for (const name of names) {
    const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`^\\*?${escaped}\\*?`, "i"), "").trim();
  }
  // whatever separated the name from the sentence, plus a price we have already shown
  out = out.replace(/^[·—–:,-]+\s*/, "").replace(/^(?:\*?[₹$€£][\d,.]+\*?)\s*[·—–:,-]*\s*/, "").trim();
  return out;
}


/**
 * The cart, written out for the employee to read aloud.
 *
 * The engine owns what is in it; the employee owns what is said about it. Without
 * this the two drift apart — a customer was told both shirts were in their bag when
 * only one ever made it there.
 */
function formatCart(cart, { checkingOut = false, checkoutMessage = "", maxChars = 500 } = {}) {
  const lines = (Array.isArray(cart) ? cart : []).filter((item) => item && item.name);
  if (!lines.length) {
    return checkingOut
      ? "THEIR CART IS EMPTY. Say so plainly and offer to help them pick something."
      : "";
  }
  const currency = lines[0].currency || "₹";
  const total = lines.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);
  const body = lines.slice(0, 20).map((item) =>
    `- ${item.quantity || 1} × ${clip(item.name, 48)} · ${item.currency || currency}${Number(item.price) || 0}`);
  const head = checkingOut
    ? "THEY WANT TO CHECK OUT. This is their cart — confirm the order with exactly this total:"
    : "THEIR CART RIGHT NOW (read it from here; never state a cart from memory):";
  const out = [head, ...body, `Total: ${currency}${total.toFixed(2)}`];
  if (checkingOut && String(checkoutMessage || "").trim()) {
    out.push(`What happens next, in your own words: ${clip(checkoutMessage, 160)}`);
  }
  return out.join("\n").slice(0, maxChars);
}


// What the employee is allowed to do, rather than only say. It names products; the
// catalogue supplies every price, and the engine does the arithmetic — a shop where
// the model could invent a total is a shop that overcharges someone eventually.
const SALES_ACTION_RULES =
  'SALES TOOL: salesAction is null, or {show: [product names], add: [{product, quantity}], '
  + 'remove: [product names], checkout: true}. Use exact names from your catalogue — anything '
  + 'else is dropped. show sends their photographs and an add button, so name products there '
  + 'instead of listing them in reply. add when they say to add one; remove when they drop it; '
  + 'checkout only when they are ready to order, and never state a total yourself.';

/** The catalogue entry a name refers to, or null. Prices only ever come from here. */
function resolveProduct(nodes, name) {
  const wanted = String(name || "").trim();
  if (wanted.length < 3) return null;
  const all = [];
  for (const node of nodes || []) {
    if (!node || !CATALOG_TYPES.has(node.type)) continue;
    const c = node.config || {};
    const currency = String(c.currency || "₹").trim() || "₹";
    const list = node.type === "product_card" ? [c] : [...(c.products || []), ...(c.items || [])];
    list.forEach((product, index) => {
      const label = String(product?.name || "").trim();
      if (!label) return;
      const price = Number(product?.price);
      all.push({
        key: `${node.id}:${index}`, name: label, price: Number.isFinite(price) ? price : null,
        currency, specifications: String(product?.specifications || ""),
        description: String(product?.description || ""), image: String(product?.image || ""),
        caption: [label, Number.isFinite(price) ? `${currency}${price}` : "",
          clip(product?.specifications || product?.description, 90)].filter(Boolean).join(" · "),
      });
    });
  }
  const exact = all.find((item) => normalizeForMatch(item.name) === normalizeForMatch(wanted));
  if (exact) return exact;
  // Longest name first, so "Wool Scarf" cannot win over "Tartan Wool Scarf — Red".
  return [...all].sort((a, b) => b.name.length - a.name.length)
    .find((item) => mentions(wanted, item.name) || mentions(item.name, wanted)) || null;
}

/**
 * Runs what the employee asked for against the catalogue and the cart it was given.
 * Pure: hands back a new cart rather than editing the session, so what the engine
 * stores is always something this function agreed to.
 */
function applySalesAction(nodes, cart, action, { maxShow = 20 } = {}) {
  const result = { cart: [...(Array.isArray(cart) ? cart : [])], show: [], checkout: false, unknown: [] };
  if (!action || typeof action !== "object" || Array.isArray(action)) return result;

  const resolve = (name) => {
    const product = resolveProduct(nodes, name);
    if (!product) result.unknown.push(String(name || "").slice(0, 60));
    return product;
  };

  for (const name of (Array.isArray(action.show) ? action.show : []).slice(0, maxShow)) {
    const product = resolve(name);
    if (product && product.image && !result.show.some((item) => item.key === product.key)) result.show.push(product);
  }

  for (const entry of (Array.isArray(action.add) ? action.add : []).slice(0, 20)) {
    const product = resolve(typeof entry === "string" ? entry : entry?.product);
    if (!product || product.price == null) continue;
    const quantity = Math.min(99, Math.max(1, Math.round(Number(typeof entry === "object" ? entry?.quantity : 1) || 1)));
    const line = result.cart.find((item) => item.key === product.key);
    if (line) line.quantity += quantity;
    else result.cart.push({ ...product, quantity });
  }

  for (const name of (Array.isArray(action.remove) ? action.remove : []).slice(0, 20)) {
    const product = resolve(name);
    if (product) result.cart = result.cart.filter((item) => item.key !== product.key);
  }

  result.checkout = action.checkout === true && result.cart.length > 0;
  return result;
}

/** An order, as a flat record the owner can read in the Data tab. */
function orderRecord(cart) {
  const lines = (Array.isArray(cart) ? cart : []).filter((item) => item && item.name);
  if (!lines.length) return null;
  const currency = lines[0].currency || "₹";
  const total = lines.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);
  return {
    order: lines.map((item) => `${item.quantity || 1} × ${item.name}`).join(", ").slice(0, 600),
    order_total: `${currency}${total.toFixed(2)}`,
    order_items: String(lines.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)),
    order_placed_at: new Date().toISOString().slice(0, 16).replace("T", " "),
  };
}

/**
 * Drops catalogue image links a reply pasted as text. The photo is attached as media
 * right after, so the raw URL is noise at best and a wrong link at worst.
 */
function stripImageLinks(nodes, text) {
  let out = String(text || "");
  const hosts = new Set();
  for (const node of nodes || []) {
    if (!node || !CATALOG_TYPES.has(node.type)) continue;
    const c = node.config || {};
    const list = node.type === "product_card" ? [c] : [...(c.products || []), ...(c.items || [])];
    for (const product of list) {
      const image = String(product?.image || "").trim();
      const match = /^https:\/\/([^/]+)/i.exec(image);
      if (match) hosts.add(match[1].toLowerCase());
    }
  }
  if (!hosts.size) return out;
  out = out.replace(/https:\/\/([^\s)\]]+)/gi, (url, rest) => {
    const host = String(rest).split("/")[0].toLowerCase();
    return hosts.has(host) ? "" : url;
  });
  // tidy the punctuation the link left behind
  return out.replace(/[ \t]*[:·—-]?[ \t]*\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * The whole selling layer for one turn. Capped: this rides on top of everything an
 * AI Employee already carries, and the block is meant to cost what that one costs.
 */
function buildSalesContext(nodes, { maxChars = 2000, query = "" } = {}) {
  let budget = Math.max(0, maxChars - SALES_PLAYBOOK.length - 2);
  const parts = [SALES_PLAYBOOK];

  // What they just asked about outranks a general sample. Without this the employee
  // only ever saw the handful of products that fitted the prompt, and told a customer
  // asking for shirts that there were none — in a shop with three.
  const hits = query ? searchCatalog(nodes, query, { maxHits: 6, broad: true }) : [];
  if (hits.length) {
    const header = "WHAT THEY ASKED ABOUT (from your catalogue):";
    const block = [header, ...hits.map((hit) => `- ${hit}`)].join("\n");
    if (block.length + 2 <= budget) {
      parts.push(block);
      budget -= block.length + 2;
    }
  }

  // The rest of the budget shows a spread of the range, skipping anything already above.
  const catalog = formatCatalog(nodes, { maxChars: budget, exclude: hits });
  if (catalog) parts.push(catalog);
  return parts.filter(Boolean).join("\n\n").slice(0, maxChars);
}

module.exports = { SALES_PLAYBOOK, SALES_IMAGE_TASK, formatCatalog, searchCatalog, productImages, splitForCards, mentions, formatCart, stripImageLinks, buildSalesContext,
  SALES_ACTION_RULES, resolveProduct, applySalesAction, orderRecord };
