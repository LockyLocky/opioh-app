import "server-only";
import { supabaseAdmin } from "./supabase/admin.ts";
import { toBillingStatus } from "./billing.ts";
import { periodEnd, type StripeSubscription } from "./stripe.ts";

// Writes to the billing columns. Only the server does this, with the service
// key: signed-in users can't touch these columns (0004_billing.sql).

// Records a subscription on a company. Returns false if it was ignored.
export async function applySubscription(companyId: string, sub: StripeSubscription): Promise<boolean> {
  const admin = supabaseAdmin();
  const { data: current, error } = await admin.from("companies").select("billing_status, stripe_subscription_id").eq("id", companyId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!current) return false;
  const status = toBillingStatus(sub.status);
  // An old subscription ending must not overwrite a newer one that's running.
  if (current.stripe_subscription_id && current.stripe_subscription_id !== sub.id && !["active", "trialing", "past_due"].includes(status)) return false;
  const { error: upErr } = await admin.from("companies").update({
    billing_status: status,
    stripe_customer_id: sub.customer,
    stripe_subscription_id: sub.id,
    billing_period_end: periodEnd(sub),
    billing_cancel_at_period_end: Boolean(sub.cancel_at_period_end),
  }).eq("id", companyId);
  if (upErr) throw new Error(upErr.message);
  return true;
}

// Finds the company a subscription belongs to: its metadata first, then the customer.
export async function companyForSubscription(sub: StripeSubscription): Promise<string | null> {
  if (sub.metadata?.company_id) return sub.metadata.company_id;
  const { data } = await supabaseAdmin().from("companies").select("id").eq("stripe_customer_id", sub.customer).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function stripeCustomerId(companyId: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("companies").select("stripe_customer_id").eq("id", companyId).maybeSingle();
  return (data?.stripe_customer_id as string | undefined) ?? null;
}

// Ticks a getting-started step that can't be read from the data (like
// "downloaded a change order PDF"). Best effort: a failure here never breaks the page.
export async function markOnboarding(companyId: string, current: Record<string, string>, key: string) {
  if (current[key]) return;
  try {
    const { error } = await supabaseAdmin().from("companies")
      .update({ onboarding: { ...current, [key]: new Date().toISOString() } }).eq("id", companyId);
    if (error) console.error("markOnboarding:", error.message);
  } catch (e) {
    console.error("markOnboarding:", e);
  }
}
