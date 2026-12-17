"use strict";

// How many products a workspace may keep in its Catalog.
//
// The cap is on the library, not on any single block: a plan limits how much a business
// can sell through FlowBot, not how it arranges those products across bots. A plan row
// may override the number — the map is the default, not the authority.
const PRODUCT_LIBRARY_CAPS = { free: 10, starter: 100, scale: 500, test_1rs: 100 };

function productLibraryCap(plan) {
  const configured = Number(plan?.limits?.productLibraryMax);
  if (Number.isFinite(configured) && configured > 0) return configured;
  const id = String(plan?.id || "free").toLowerCase();
  return PRODUCT_LIBRARY_CAPS[id] ?? PRODUCT_LIBRARY_CAPS.free;
}

module.exports = { PRODUCT_LIBRARY_CAPS, productLibraryCap };
