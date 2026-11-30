import Link from "next/link";
import { getContext, isAdmin, isDemo } from "@/lib/db";
import { paywallOn, STATUS_LABEL } from "@/lib/billing";
import { priceLabel, stripe, type StripePrice } from "@/lib/stripe";
import { openBillingPortal, startCheckout } from "./actions";

export const metadata = { title: "Subscription" };

const NOTICE: Record<string, string> = {
  preview: "That's the sample company, so it can't be changed. Start your subscription to get your own company and do this for real.",
  lapsed: "Your subscription has ended, so your company is read-only. Everything is still here. Restart your subscription to make changes again.",
};
const ERROR: Record<string, string> = {
  role: "Only the owner or an office admin can manage the subscription.",
  setup: "Subscriptions aren't set up yet. (Stripe settings are missing in Vercel.)",
  stripe: "Stripe didn't respond. Please try again in a minute.",
  portal: "Couldn't open the billing portal. Please try again in a minute.",
  nocustomer: "There's no billing account yet. Start a subscription first.",
};

const INCLUDED = [
  "T&M tickets on the phone, signed by the GC on screen",
  "Automatic pricing from your own rates and markups",
  "Change order PDFs and the tracking board",
  "Automatic GC follow-up emails",
  "Daily reports, pay applications (G702 / G703) and job cost",
  "Nevada lien waivers and lien deadlines",
  "Export to QuickBooks, Sage or Foundation",
  "Unlimited foremen and office users",
];

export default async function SubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const { session } = await getContext();
  const admin = isAdmin(session);
  const b = session.billing;
  const on = paywallOn() && !isDemo();

  let price: StripePrice | null = null;
  if (on && session.access !== "full") {
    try {
      price = await stripe.getPrice(process.env.STRIPE_PRICE_ID!.trim());
    } catch (e) {
      console.error("subscribe: price", e);
    }
  }
  const label = priceLabel(price);
  const renew = b.periodEnd ? new Date(b.periodEnd).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="h1">Subscription</h1>
        <p className="text-sm text-muted">{b.companyName}</p>
      </div>

      {q.locked && NOTICE[q.locked] && <p className="rounded-lg bg-warn-soft px-4 py-3 text-sm text-warn">{NOTICE[q.locked]}</p>}
      {q.error && ERROR[q.error] && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{ERROR[q.error]}</p>}
      {q.pending && session.access !== "full" && (
        <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
          Thanks! Stripe is still confirming the payment. This usually takes a few seconds: <Link href="/subscribe" className="font-semibold underline">refresh</Link>.
        </p>
      )}
      {q.canceled && <p className="rounded-lg bg-paper px-4 py-3 text-sm text-muted">Checkout was canceled. Nothing was charged.</p>}

      {!on ? (
        <section className="card p-4 sm:p-5">
          <h2 className="font-bold">Everything is unlocked</h2>
          <p className="mt-1 text-sm text-muted">Subscriptions aren&apos;t switched on for this app yet, so every company has full access.</p>
        </section>
      ) : session.access === "full" ? (
        <section className="card space-y-3 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold">Your plan</h2>
            <span className="badge bg-brand-soft text-brand-dark">{STATUS_LABEL[b.status]}</span>
          </div>
          {b.status === "comp" ? (
            <p className="text-sm text-muted">Your company has complimentary access. Nothing to pay.</p>
          ) : (
            <p className="text-sm text-muted">
              {b.status === "past_due"
                ? "Your last payment didn't go through. Stripe will retry the card; update it in the billing portal to avoid an interruption."
                : renew ? `${b.cancelAtPeriodEnd ? "Ends" : "Renews"} on ${renew}.` : "Active."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {admin && b.hasCustomer && <form action={openBillingPortal}><button className="btn-secondary">Manage billing and invoices</button></form>}
            <Link href="/start" className="btn-secondary">Getting started checklist</Link>
          </div>
        </section>
      ) : (
        <section className="card space-y-4 p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-bold">
              {session.access === "preview" ? "Get your own company" : "Restart your subscription"}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {session.access === "preview"
                ? "Right now you're looking around Sierra Peak Electric, a sample company. Subscribe and you get your own blank company, with a getting started checklist that walks you through setup."
                : "Your data is safe and still here. Restart to make changes and send GC follow-ups again."}
            </p>
          </div>
          {label && <p className="text-2xl font-bold">{label}</p>}
          <ul className="space-y-1.5 text-sm">
            {INCLUDED.map((x) => <li key={x} className="flex gap-2"><span className="text-brand">✓</span>{x}</li>)}
          </ul>
          {admin ? (
            <div className="flex flex-wrap gap-2">
              <form action={startCheckout}><button className="btn-primary">{session.access === "preview" ? "Start subscription" : "Restart subscription"}</button></form>
              {b.hasCustomer && <form action={openBillingPortal}><button className="btn-secondary">Billing history</button></form>}
            </div>
          ) : (
            <p className="text-sm text-muted">Ask your company&apos;s owner to start the subscription.</p>
          )}
          <p className="text-xs text-muted">Secure checkout by Stripe. Cancel any time from the billing portal.</p>
        </section>
      )}
    </div>
  );
}
