const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { paymentSignature, safeEqualHex } = require("./billing");

test("Razorpay checkout signature matches HMAC-SHA256(order_id|payment_id)", () => {
  const orderId = "order_test_123";
  const paymentId = "pay_test_456";
  const secret = "test_secret_for_unit_test";
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  const actual = paymentSignature(orderId, paymentId, secret);
  assert.equal(actual, expected);
  assert.equal(safeEqualHex(expected, actual), true);
});

test("Razorpay checkout signature rejects mismatches and malformed values", () => {
  const expected = paymentSignature("order_test_123", "pay_test_456", "test_secret_for_unit_test");
  assert.equal(safeEqualHex(expected, "0".repeat(64)), false);
  assert.equal(safeEqualHex(expected, "not-a-signature"), false);
  assert.equal(safeEqualHex(expected, ""), false);
});
