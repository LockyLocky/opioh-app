"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { stripeCustomerId } from "@/lib/billing-store";

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "app.opioh.com";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// Sends an owner or admin to Stripe's own checkout page to start the subscription.
export async function startCheckout() {
  const { session } = await getContext();
  if (!isAdmin(session)) redirect("/subscribe?error=role");
  if (session.access === "full") redirect("/subscribe");
  const price = process.env.STRIPE_PRICE_ID?.trim();
  if (!price) redirect("/subscribe?error=setup");
  const base = await origin();
  const companyId = session.billing.companyId;
  const customer = await stripeCustomerId(companyId);
  let url: string | null = null;
  try {
    const checkout = await stripe.createCheckout({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: companyId,
      metadata: { company_id: companyId },
      subscription_data: { metadata: { company_id: companyId, company_name: session.billing.companyName } },
      ...(customer ? { customer } : { customer_email: session.email }),
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      success_url: `${base}/subscribe/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/subscribe?canceled=1`,
    });
    url = checkout.url;
  } catch (e) {
    console.error("startCheckout:", e);
  }
  redirect(url ?? "/subscribe?error=stripe");
}

// Stripe's billing portal: change card, see invoices, cancel.
export async function openBillingPortal() {
  const { session } = await getContext();
  if (!isAdmin(session)) redirect("/subscribe?error=role");
  const customer = await stripeCustomerId(session.billing.companyId);
  if (!customer) redirect("/subscribe?error=nocustomer");
  let url: string | null = null;
  try {
    url = (await stripe.createPortal({ customer, return_url: `${await origin()}/subscribe` })).url;
  } catch (e) {
    console.error("openBillingPortal:", e);
  }
  redirect(url ?? "/subscribe?error=portal");
}
