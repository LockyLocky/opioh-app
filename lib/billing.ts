// Who can do what, based on the company's subscription. Pure, so it's tested.
//
// - "full": a paying (or complimentary) company works on its own data.
// - "preview": signed up but never paid. They look around the sample company
//   (Sierra Peak Electric) and can't change anything.
// - "lapsed": they paid once and the subscription ended. Their own data stays
//   visible, read-only, until they restart.

export type Access = "full" | "preview" | "lapsed";

// Stripe subscription statuses, plus "none" (never subscribed) and "comp"
// (free access you give a pilot customer by hand).
export const BILLING_STATUSES = [
  "none", "comp", "trialing", "active", "past_due", "unpaid", "canceled", "incomplete", "incomplete_expired", "paused",
] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];

// Statuses that may change data. past_due keeps working while Stripe retries
// the card, so a failed payment doesn't lock a crew out mid-week.
// Keep in step with public.company_can_write() in 0004_billing.sql.
export const WRITABLE: readonly BillingStatus[] = ["comp", "trialing", "active", "past_due"];
const LAPSED: readonly BillingStatus[] = ["canceled", "unpaid", "paused"];

export function toBillingStatus(s: unknown): BillingStatus {
  return (BILLING_STATUSES as readonly string[]).includes(String(s)) ? (s as BillingStatus) : "none";
}

export function accessFor(status: BillingStatus, paywallOn: boolean): Access {
  if (!paywallOn) return "full";
  if (WRITABLE.includes(status)) return "full";
  if (LAPSED.includes(status)) return "lapsed";
  return "preview"; // none, incomplete, incomplete_expired
}

// The paywall turns on once Stripe is set up in Vercel. Until then every
// company works as before, so deploying this changes nothing by itself.
export function paywallOn(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.STRIPE_SECRET_KEY?.trim() && env.STRIPE_PRICE_ID?.trim());
}

export type Billing = {
  companyId: string; // the person's own company, even while they look at the sample one
  companyName: string;
  status: BillingStatus;
  hasCustomer: boolean; // has a Stripe customer, so the billing portal works
  periodEnd: string | null; // when the current paid period ends
  cancelAtPeriodEnd: boolean;
  onboarding: Record<string, string>; // checklist steps ticked by hand, with the time
  columnsMissing?: boolean; // 0004_billing.sql not run yet
};

export const STATUS_LABEL: Record<BillingStatus, string> = {
  none: "Not subscribed", comp: "Complimentary", trialing: "Trial", active: "Active", past_due: "Payment failed, retrying",
  unpaid: "Unpaid", canceled: "Canceled", incomplete: "Payment not finished", incomplete_expired: "Payment not finished", paused: "Paused",
};
