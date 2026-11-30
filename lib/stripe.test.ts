import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { formEncode, periodEnd, priceLabel, verifyStripeSignature } from "./stripe.ts";

test("form-encodes nested params the way Stripe expects", () => {
  const s = formEncode({ mode: "subscription", line_items: [{ price: "price_1", quantity: 1 }], metadata: { company_id: "abc" }, skip: undefined, success_url: "https://x/y?session_id={CHECKOUT_SESSION_ID}" });
  assert.equal(
    decodeURIComponent(s),
    "mode=subscription&line_items[0][price]=price_1&line_items[0][quantity]=1&metadata[company_id]=abc&success_url=https://x/y?session_id={CHECKOUT_SESSION_ID}",
  );
});

const secret = "whsec_test";
const sign = (payload: string, t: number, key = secret) => `t=${t},v1=${createHmac("sha256", key).update(`${t}.${payload}`).digest("hex")}`;

test("accepts a correctly signed webhook", () => {
  const body = '{"type":"checkout.session.completed"}';
  assert.equal(verifyStripeSignature(body, sign(body, 1000), secret, 1000), true);
  // Stripe may send several v1 signatures while a secret is being rolled.
  assert.equal(verifyStripeSignature(body, `${sign(body, 1000, "old")},v1=${sign(body, 1000).split("v1=")[1]}`, secret, 1000), true);
});

test("rejects forged, altered, old or missing signatures", () => {
  const body = '{"type":"checkout.session.completed"}';
  assert.equal(verifyStripeSignature(body, sign(body, 1000, "wrong"), secret, 1000), false);
  assert.equal(verifyStripeSignature(body + " ", sign(body, 1000), secret, 1000), false);
  assert.equal(verifyStripeSignature(body, sign(body, 1000), secret, 1000 + 301), false);
  assert.equal(verifyStripeSignature(body, null, secret, 1000), false);
  assert.equal(verifyStripeSignature(body, "t=1000", secret, 1000), false);
  assert.equal(verifyStripeSignature(body, sign(body, 1000), "", 1000), false);
});

test("reads the period end from either API shape", () => {
  const base = { id: "sub_1", object: "subscription" as const, status: "active", customer: "cus_1", cancel_at_period_end: false };
  assert.equal(periodEnd({ ...base, items: { data: [{ current_period_end: 1_800_000_000 }] } }), "2027-01-15T08:00:00.000Z");
  assert.equal(periodEnd({ ...base, current_period_end: 1_800_000_000 }), "2027-01-15T08:00:00.000Z");
  assert.equal(periodEnd(base), null);
});

test("formats the price", () => {
  assert.equal(priceLabel({ id: "p", unit_amount: 50000, currency: "usd", recurring: { interval: "month", interval_count: 1 } }), "$500 per month");
  assert.equal(priceLabel({ id: "p", unit_amount: 29950, currency: "usd", recurring: { interval: "month", interval_count: 3 } }), "$299.50 every 3 months");
  assert.equal(priceLabel(null), "");
});
