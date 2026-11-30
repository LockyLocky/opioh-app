import { connection } from "next/server";
import { stripe, verifyStripeSignature, type StripeCheckoutSession } from "@/lib/stripe";
import { applySubscription, companyForSubscription } from "@/lib/billing-store";

// Stripe calls this when someone pays, a renewal fails, or a subscription is
// changed or canceled. Set it up in Stripe > Developers > Webhooks (see README).
export async function POST(req: Request) {
  await connection();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return Response.json({ error: "STRIPE_WEBHOOK_SECRET is not set" }, { status: 500 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return Response.json({ error: "Bad signature" }, { status: 400 });
  }

  const event = JSON.parse(payload) as { type: string; data: { object: Record<string, unknown> } };
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const cs = event.data.object as unknown as StripeCheckoutSession;
        const companyId = cs.client_reference_id ?? cs.metadata?.company_id;
        const subId = typeof cs.subscription === "string" ? cs.subscription : cs.subscription?.id;
        if (companyId && subId) await applySubscription(companyId, await stripe.getSubscription(subId));
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        // Re-read it from Stripe so events arriving out of order still end on the latest state.
        const sub = await stripe.getSubscription(String(event.data.object.id));
        const companyId = await companyForSubscription(sub);
        if (companyId) await applySubscription(companyId, sub);
        else console.warn("stripe webhook: no company for subscription", sub.id);
        break;
      }
      default:
        break; // other events are fine to ignore
    }
  } catch (e) {
    console.error("stripe webhook:", event.type, e);
    return Response.json({ error: "Failed, Stripe will retry" }, { status: 500 });
  }
  return Response.json({ received: true });
}
