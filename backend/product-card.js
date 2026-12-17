"use strict";

// One product, one card, everywhere.
//
// The Store Catalog block and the AI Sales Employee were each drawing their own: one
// with a labelled block of details, the other with a one-line caption and a sentence
// underneath it. The same shop looked like two shops depending on which half of it a
// customer was talking to, and the salesperson's version put chat text between the
// products. A card is a card: the photograph, what it is, what it costs, and the one
// button that buys it.

const CTRL = "\u0000";
const MENU_MARK = "\u2063MENU:";

const clean = (value) => String(value == null ? "" : value).trim();

/**
 * The card's words. Price and stock are quoted exactly as the owner typed them —
 * nothing here rounds, reformats or guesses at a number.
 */
function cardCaption(product, { currency = "₹" } = {}) {
  const price = clean(product.price);
  const stock = clean(product.stock);
  return [
    `🛍️ ${clean(product.name) || "Product"}`,
    price ? `Price: ${/^[₹$€£]/.test(price) ? price : currency + price}` : "",
    clean(product.specifications) ? `Specs: ${clean(product.specifications)}` : "",
    clean(product.description),
    stock ? `In stock: ${stock}` : "",
  ].filter(Boolean).join("\n");
}

/**
 * The messages that make up one card: the photograph with everything written under
 * it, then the button that adds it. A product with no photo puts its words in the
 * button's own message instead, so nothing is lost and the shape still holds.
 *
 * `buttonLabel` is null for a product that cannot be bought — no price, no button.
 */
function productCard(product, { currency = "₹", buttonLabel = "Add to Cart", prompt = "Add this product to your cart?" } = {}) {
  const caption = cardCaption(product, { currency });
  const image = clean(product.image);
  const hasImage = /^https:\/\//i.test(image);
  const messages = [];
  if (hasImage) messages.push(`${CTRL}MEDIA:${JSON.stringify({ mediaType: "image", url: image, caption })}`);
  if (buttonLabel) {
    messages.push(`${MENU_MARK}${JSON.stringify({ prompt: hasImage ? prompt : caption, options: [buttonLabel] })}`);
  } else if (!hasImage) {
    messages.push(caption);
  }
  return messages;
}

module.exports = { productCard, cardCaption };
