"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const { productLibraryCap, PRODUCT_LIBRARY_CAPS } = require("../plan-limits");

test("each plan holds the number of products it was sold",()=>{
  assert.equal(productLibraryCap({ id: "free" }), 10);
  assert.equal(productLibraryCap({ id: "starter" }), 100);
  assert.equal(productLibraryCap({ id: "scale" }), 500);
  assert.equal(productLibraryCap({ id: "FREE" }), 10, "plan ids arrive in both cases");
});

test("an unknown or missing plan is treated as free, never as unlimited",()=>{
  assert.equal(productLibraryCap({ id: "enterprise_2027" }), PRODUCT_LIBRARY_CAPS.free);
  assert.equal(productLibraryCap({}), PRODUCT_LIBRARY_CAPS.free);
  assert.equal(productLibraryCap(null), PRODUCT_LIBRARY_CAPS.free);
});

test("a plan row can raise the cap without a deploy",()=>{
  assert.equal(productLibraryCap({ id: "starter", limits: { productLibraryMax: 250 } }), 250);
  // Nonsense in the column must not become an unlimited plan.
  for (const bad of [0, -5, "lots", null]) {
    assert.equal(productLibraryCap({ id: "starter", limits: { productLibraryMax: bad } }), 100, String(bad));
  }
});
