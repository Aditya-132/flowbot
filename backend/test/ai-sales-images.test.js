const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../ai-sales");
const { handleMessage } = require("../engine");

const CTRL = "\u0000";

const flow = () => ({
  id: "sales-images",
  nodes: [
    { id: "w", type: "welcome", config: { message: "Hi" } },
    { id: "sales", type: "ai_sales_employee", config: { context: "You sell knitwear.", errorMessage: "Sorry." } },
    { id: "shop", type: "store_catalog", config: { title: "Knitwear", currency: "₹", products: [
      { name: "Fair Isle Crew Sweater", price: 2699, stock: 20, specifications: "Lambswool · Navy · S–XXL",
        image: "https://images.example.com/fair-isle.jpg" },
      { name: "Quilted Gilet — Olive", price: 3499, stock: 8, specifications: "Recycled fill · S–XXL",
        image: "https://images.example.com/gilet.jpg" },
      { name: "Wool Socks — Box of 3", price: 899, stock: 50, specifications: "Merino · UK 6–11" },
      { name: "Merino Roll Neck", price: 2899, image: "https://images.example.com/rollneck.jpg" },
      { name: "Lambswool V-Neck", price: 2399, image: "https://images.example.com/vneck.jpg" },
      { name: "Shawl Collar Cardigan", price: 3799, image: "https://images.example.com/shawl.jpg" },
      { name: "Thermal Henley", price: 1599, image: "https://images.example.com/henley.jpg" },
      { name: "Corduroy Shirt", price: 2499, image: "https://images.example.com/cord.jpg" },
      { name: "Mystery Knit", image: "https://images.example.com/mystery.jpg" },
    ] } },
    { id: "cart", type: "cart", config: { title: "Your bag", currency: "₹", checkoutMessage: "Order received." } },
  ],
  edges: [{ from: "w", fromPort: 0, to: "sales" }],
});

/** Run one customer turn with the model replying exactly `reply`. */
async function turn(reply, text = "show me something warm", session = { state: "sales", vars: {} }) {
  const realFetch = global.fetch;
  const realKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({ choices: [{ message: { content: reply } }] }),
    text: async () => JSON.stringify({ choices: [{ message: { content: reply } }] }),
  });
  try {
    return await handleMessage(flow(), text, session);
  } finally {
    global.fetch = realFetch;
    if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey;
  }
}

const media = (replies) => replies
  .filter((reply) => reply.startsWith(`${CTRL}MEDIA:`))
  .map((reply) => JSON.parse(reply.slice(`${CTRL}MEDIA:`.length)));

test("naming a product sends its photograph", async () => {
  const replies = await turn("The Fair Isle Crew Sweater at ₹2,699 would suit him.");
  const photos = media(replies);
  assert.equal(photos.length, 1);
  assert.equal(photos[0].url, "https://images.example.com/fair-isle.jpg");
  assert.equal(photos[0].mediaType, "image");
  assert.match(photos[0].caption, /Fair Isle Crew Sweater · ₹2699/);
});

test("a product named without its colour still matches", async () => {
  const photos = media(await turn("Try the Quilted Gilet — it layers over anything."));
  assert.equal(photos.length, 1);
  assert.equal(photos[0].url, "https://images.example.com/gilet.jpg");
});

test("a product with no photo sends no media, and nothing breaks", async () => {
  const replies = await turn("Wool Socks — Box of 3 are ₹899 and always welcome.");
  assert.deepEqual(media(replies), []);
  assert.match(replies.join("\n"), /Wool Socks/);
});

test("a reply that names nothing sends no photos", async () => {
  assert.deepEqual(media(await turn("Happy to help — who is the gift for?")), []);
});

test("an image link the model pasted is replaced by the photo itself", async () => {
  const replies = await turn("Here it is: Fair Isle Crew Sweater https://images.example.com/fair-isle.jpg ₹2,699");
  const text = replies.filter((reply) => !reply.startsWith(CTRL)).join("\n");
  assert.doesNotMatch(text, /https:\/\/images\.example\.com/, "the raw link should not reach the customer");
  assert.match(text, /Fair Isle Crew Sweater/);
  assert.equal(media(replies)[0].url, "https://images.example.com/fair-isle.jpg");
});

test("links that are not catalogue images are left alone", () => {
  const kept = S.stripImageLinks(flow().nodes, "Pay here: https://rzp.io/l/aurelia");
  assert.equal(kept, "Pay here: https://rzp.io/l/aurelia");
});

test("five photos go out in one turn, and the rest are offered", () => {
  const nodes = [{ type: "store_catalog", config: { currency: "₹", products:
    Array.from({ length: 8 }, (_, i) => ({ name: `Cable Sweater Number ${i + 1}`, price: 1999, image: `https://img.example.com/${i}.jpg` })) } }];
  const named = Array.from({ length: 8 }, (_, i) => `Cable Sweater Number ${i + 1}`).join(", ");
  assert.equal(S.productImages(nodes, named).length, 5, "the default batch is five");
  assert.equal(S.productImages(nodes, named, { max: 0 }).length, 8, "the caller can see them all");
});

test("the playbook tells the model not to paste links or list products as text", () => {
  assert.match(S.SALES_PLAYBOOK, /never paste an image link/i);
  assert.match(S.SALES_PLAYBOOK, /Never list products as text/i);
  assert.ok(S.SALES_PLAYBOOK.length <= 1400, `playbook grew to ${S.SALES_PLAYBOOK.length} chars`);
});

const SEVEN = "Merino Roll Neck, Lambswool V-Neck, Shawl Collar Cardigan, Thermal Henley, "
  + "Corduroy Shirt, Fair Isle Crew Sweater, Quilted Gilet — Olive";

test("five photos go out, and the rest are offered rather than dumped", async () => {
  const session = { state: "sales", vars: {} };
  const replies = await turn(`Here are some ideas: ${SEVEN}.`, "show me warm things", session);
  assert.equal(media(replies).length, 5, "a customer gets five photos at most");
  assert.equal(session.salesPhotoQueue.length, 2, "the rest wait in the session");
  assert.match(replies.join("\n"), /Want to see the other 2\?/);
});

test("saying yes sends the rest without asking the model again", async () => {
  const session = { state: "sales", vars: {} };
  await turn(`Here are some ideas: ${SEVEN}.`, "show me warm things", session);
  // No fetch stub this time: reaching the model at all would throw.
  const replies = await handleMessage(flow(), "yes", session);
  assert.equal(media(replies).length, 2);
  assert.equal(session.salesPhotoQueue, undefined, "the queue is spent");
  assert.doesNotMatch(replies.join("\n"), /Want to see the other/);
});

test("a queue does not swallow a real question", async () => {
  const session = { state: "sales", vars: {} };
  await turn(`Here are some ideas: ${SEVEN}.`, "show me warm things", session);
  const replies = await turn("The Thermal Henley is ₹1,599.", "how much is the henley?", session);
  assert.equal(session.salesPhotoQueue, undefined, "asking something else clears the queue");
  assert.match(replies.join("\n"), /Thermal Henley/);
});

test("a reply naming five or fewer offers nothing extra", async () => {
  const session = { state: "sales", vars: {} };
  const replies = await turn("Try the Fair Isle Crew Sweater.", "ideas?", session);
  assert.equal(media(replies).length, 1);
  assert.equal(session.salesPhotoQueue, undefined);
  assert.doesNotMatch(replies.join("\n"), /Want to see the other/);
});

test("double asterisks become WhatsApp's single asterisk", async () => {
  const replies = await turn("### Warmest pick\n**Fair Isle Crew Sweater** is ₹2,699.");
  const text = replies.filter((reply) => !reply.startsWith(CTRL)).join("\n");
  assert.doesNotMatch(text, /\*\*/, "WhatsApp renders ** literally");
  assert.match(text, /\*Fair Isle Crew Sweater\*/);
  assert.doesNotMatch(text, /#/, "a heading would show its hashes");
  assert.match(text, /Warmest pick/, "the heading's words stay");
});

test("the follow-up question follows the bot's language", async () => {
  const japanese = { ...flow(), language: "ja" };
  const session = { state: "sales", vars: {} };
  const realFetch = global.fetch;
  const realKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({ ok: true, status: 200,
    json: async () => ({ choices: [{ message: { content: `Ideas: ${SEVEN}.` } }] }) });
  try {
    const replies = await handleMessage(japanese, "warm things", session);
    assert.match(replies.join("\n"), /残りの 2 点/);
  } finally {
    global.fetch = realFetch;
    if (realKey === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = realKey;
  }
});

const MENU = "\u2063MENU:";
const menus = (replies) => replies
  .filter((reply) => reply.startsWith(MENU))
  .map((reply) => JSON.parse(reply.slice(MENU.length)));

test("every product photo arrives with its own Add to Cart button", async () => {
  const replies = await turn("The Fair Isle Crew Sweater and the Quilted Gilet — Olive both work.");
  assert.equal(media(replies).length, 2);
  assert.deepEqual(menus(replies).map((menu) => menu.options[0]), ["Add to Cart 1", "Add to Cart 2"]);
});

test("a product with no price gets a photo but no button to buy it", async () => {
  const replies = await turn("Have a look at the Mystery Knit.");
  assert.equal(media(replies).length, 1);
  assert.deepEqual(menus(replies), [], "nothing should be addable without a price");
});

test("tapping the button adds that exact product to the cart", async () => {
  const session = { state: "sales", vars: {} };
  await turn("The Fair Isle Crew Sweater and the Quilted Gilet — Olive both work.", "ideas?", session);
  const replies = await handleMessage(flow(), "Add to Cart 2", session);   // no model needed
  assert.equal(session.miniStoreCart.length, 1);
  assert.deepEqual(
    { name: session.miniStoreCart[0].name, price: session.miniStoreCart[0].price, quantity: session.miniStoreCart[0].quantity },
    { name: "Quilted Gilet — Olive", price: 3499, quantity: 1 });
  assert.match(replies.join("\n"), /Added Quilted Gilet — Olive to your cart/);
  assert.deepEqual(menus(replies)[0].options, ["View cart", "Keep shopping"]);
});

test("tapping it twice raises the quantity instead of duplicating the line", async () => {
  const session = { state: "sales", vars: {} };
  await turn("The Fair Isle Crew Sweater is lovely.", "ideas?", session);
  await handleMessage(flow(), "Add to Cart 1", session);
  await turn("The Fair Isle Crew Sweater is lovely.", "again please", session);
  await handleMessage(flow(), "Add to Cart 1", session);
  assert.equal(session.miniStoreCart.length, 1);
  assert.equal(session.miniStoreCart[0].quantity, 2);
});

test("asking for the cart hands over to the Cart block", async () => {
  const session = { state: "sales", vars: {} };
  await turn("The Fair Isle Crew Sweater is lovely.", "ideas?", session);
  await handleMessage(flow(), "Add to Cart 1", session);
  const replies = await handleMessage(flow(), "View cart", session);   // no model needed
  assert.match(replies.join("\n"), /Fair Isle Crew Sweater/);
  assert.match(replies.join("\n"), /Subtotal: ₹2699/);
  assert.equal(session.state, "mini_cart|cart|action");
});

test("without a Cart block the customer is told, not left silent", async () => {
  const noCart = { ...flow(), nodes: flow().nodes.filter((node) => node.type !== "cart") };
  const session = { state: "sales", vars: {}, miniStoreCart: [{ key: "shop:0", name: "Fair Isle Crew Sweater", price: 2699, quantity: 1, currency: "₹" }] };
  const replies = await handleMessage(noCart, "checkout", session);
  assert.match(replies.join("\n"), /Cart block/);
});
