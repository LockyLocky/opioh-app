import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFor, paywallOn, toBillingStatus } from "./billing.ts";

test("everyone has full access until Stripe is set up", () => {
  assert.equal(accessFor("none", false), "full");
  assert.equal(accessFor("canceled", false), "full");
});

test("never paid sees the sample company; paid works; ended is read-only", () => {
  assert.equal(accessFor("none", true), "preview");
  assert.equal(accessFor("incomplete", true), "preview");
  assert.equal(accessFor("incomplete_expired", true), "preview");
  for (const s of ["active", "trialing", "past_due", "comp"] as const) assert.equal(accessFor(s, true), "full");
  for (const s of ["canceled", "unpaid", "paused"] as const) assert.equal(accessFor(s, true), "lapsed");
});

test("unknown statuses count as not subscribed", () => {
  assert.equal(toBillingStatus("active"), "active");
  assert.equal(toBillingStatus("something_new"), "none");
  assert.equal(toBillingStatus(null), "none");
});

test("paywall needs both the secret key and the price", () => {
  assert.equal(paywallOn({}), false);
  assert.equal(paywallOn({ STRIPE_SECRET_KEY: "sk_test_x" }), false);
  assert.equal(paywallOn({ STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_ID: "price_1" }), true);
  assert.equal(paywallOn({ STRIPE_SECRET_KEY: " ", STRIPE_PRICE_ID: "price_1" }), false);
});
