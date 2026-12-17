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
    ] } },
  ],
  edges: [{ from: "w", fromPort: 0, to: "sales" }],
});

/** Run one customer turn with the model replying exactly `reply`. */
async function turn(reply, text = "show me something warm") {
  const realFetch = global.fetch;
  const realKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  global.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({ choices: [{ message: { content: reply } }] }),
    text: async () => JSON.stringify({ choices: [{ message: { content: reply } }] }),
  });
  try {
    return await handleMessage(flow(), text, { state: "sales", vars: {} });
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

test("at most three photos go out in one turn", () => {
  const nodes = [{ type: "store_catalog", config: { currency: "₹", products:
    Array.from({ length: 6 }, (_, i) => ({ name: `Cable Sweater Number ${i + 1}`, price: 1999, image: `https://img.example.com/${i}.jpg` })) } }];
  const named = Array.from({ length: 6 }, (_, i) => `Cable Sweater Number ${i + 1}`).join(", ");
  assert.equal(S.productImages(nodes, named).length, 3);
});

test("the playbook tells the model not to paste links", () => {
  assert.match(S.SALES_PLAYBOOK, /Never paste an image link/);
});
