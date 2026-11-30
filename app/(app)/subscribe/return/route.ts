import { redirect } from "next/navigation";
import { getContext } from "@/lib/db";
import { stripe, type StripeSubscription } from "@/lib/stripe";
import { applySubscription } from "@/lib/billing-store";

// Stripe sends people back here after paying. The webhook records the payment
// too, but it can lag a few seconds, so check the checkout now and unlock right away.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("session_id") ?? "";
  const { session } = await getContext();
  let ok = false;
  if (/^cs_[\w]+$/.test(id)) {
    try {
      const checkout = await stripe.getCheckout(id);
      // Only for this person's own company.
      if (checkout.client_reference_id === session.billing.companyId && checkout.status === "complete") {
        const sub = typeof checkout.subscription === "string" ? await stripe.getSubscription(checkout.subscription) : checkout.subscription as StripeSubscription | null;
        if (sub) ok = await applySubscription(session.billing.companyId, sub);
      }
    } catch (e) {
      console.error("subscribe/return:", e);
    }
  }
  redirect(ok ? "/start?welcome=1" : "/subscribe?pending=1");
}
