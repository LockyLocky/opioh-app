import "server-only";
import { createSupabaseServer } from "../supabase/server.ts";
import { supabaseAdmin } from "../supabase/admin.ts";
import { isDemo } from "./index.ts";
import { stripe } from "../stripe.ts";

export type Check = { name: string; ok: boolean; detail: string };

// Quick checks an owner can see in Settings, so setup problems show up before a pilot finds them.
export async function runSetupChecks(companyId: string): Promise<Check[]> {
  if (isDemo()) return [{ name: "Demo mode", ok: false, detail: "Supabase isn't connected, so nothing is saved for long." }];
  const out: Check[] = [{ name: "Database and logins", ok: true, detail: "Connected to Supabase." }];

  const sb = await createSupabaseServer();
  const { error: storageError } = await sb.storage.from("ticket-photos").list(companyId, { limit: 1 });
  out.push(storageError
    ? { name: "Photo storage", ok: false, detail: `Photos can't be saved yet (${storageError.message}). Re-run the storage part of supabase/migrations/0001_init.sql.` }
    : { name: "Photo storage", ok: true, detail: "The ticket-photos bucket is set up." });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    out.push({ name: "Adding team members", ok: false, detail: "SUPABASE_SERVICE_ROLE_KEY is missing in Vercel, so you can't add foremen yet." });
  } else {
    const { error } = await supabaseAdmin().auth.admin.listUsers({ perPage: 1 });
    out.push(error
      ? { name: "Adding team members", ok: false, detail: `The service key in Vercel was rejected (${error.message}). Paste the service_role key again.` }
      : { name: "Adding team members", ok: true, detail: "Service key works." });
  }
  out.push(process.env.RESEND_API_KEY
    ? { name: "GC follow-up emails", ok: true, detail: "RESEND_API_KEY is set." }
    : { name: "GC follow-up emails", ok: false, detail: "Add RESEND_API_KEY in Vercel so follow-ups can be emailed (see README)." });
  out.push(process.env.CRON_SECRET
    ? { name: "Morning follow-up run", ok: true, detail: "CRON_SECRET is set, so the weekday run can start." }
    : { name: "Morning follow-up run", ok: false, detail: "Add CRON_SECRET in Vercel so the weekday follow-up run can start." });

  // Subscriptions (README step 6).
  const key = process.env.STRIPE_SECRET_KEY?.trim(), price = process.env.STRIPE_PRICE_ID?.trim();
  if (!key || !price) {
    out.push({ name: "Subscriptions", ok: false, detail: "Stripe isn't set up, so there's no paywall: every company has full access. Add STRIPE_SECRET_KEY and STRIPE_PRICE_ID in Vercel to turn it on." });
  } else {
    try {
      const p = await stripe.getPrice(price);
      out.push({ name: "Subscriptions", ok: true, detail: `Stripe key and price work (${key.startsWith("sk_test") ? "test mode" : "live"}, ${p.id}).` });
    } catch (e) {
      out.push({ name: "Subscriptions", ok: false, detail: `Stripe rejected the key or price (${e instanceof Error ? e.message : "unknown error"}).` });
    }
    out.push(process.env.STRIPE_WEBHOOK_SECRET?.trim()
      ? { name: "Stripe webhook", ok: true, detail: "STRIPE_WEBHOOK_SECRET is set." }
      : { name: "Stripe webhook", ok: false, detail: "Add STRIPE_WEBHOOK_SECRET in Vercel, or payments made after checkout (renewals, cancellations) won't be recorded." });
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { error } = await supabaseAdmin().from("companies").select("billing_status").eq("id", companyId).maybeSingle();
    out.push(error
      ? { name: "Subscription database update", ok: false, detail: "Run supabase/migrations/0004_billing.sql in the Supabase SQL Editor (README step 6)." }
      : { name: "Subscription database update", ok: true, detail: "0004_billing.sql has been run." });
  }
  return out;
}
