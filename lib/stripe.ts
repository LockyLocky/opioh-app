import { createHmac, timingSafeEqual } from "node:crypto";

// A small Stripe client: the four API calls the app needs and webhook
// signature checks, with no SDK. Server code only (it reads the secret key).

const API = "https://api.stripe.com/v1";

// Stripe takes form-encoded bodies with nested keys: line_items[0][price]=...
export function formEncode(obj: Record<string, unknown>, prefix = ""): string {
  const out: string[] = [];
  const add = (key: string, v: unknown) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => add(`${key}[${i}]`, x));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) add(`${key}[${k}]`, x);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  };
  for (const [k, v] of Object.entries(obj)) add(prefix ? `${prefix}[${k}]` : k, v);
  return out.join("&");
}

export function stripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

async function call<T>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("Stripe isn't set up yet (STRIPE_SECRET_KEY is missing in Vercel).");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? formEncode(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new Error(`Stripe: ${json.error?.message ?? res.statusText}`);
  return json;
}

export type StripeSubscription = {
  id: string;
  object: "subscription";
  status: string;
  customer: string;
  cancel_at_period_end: boolean;
  current_period_end?: number; // older API versions
  items?: { data?: { current_period_end?: number }[] };
  metadata?: Record<string, string>;
};

export type StripeCheckoutSession = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  client_reference_id: string | null;
  customer: string | null;
  subscription: string | StripeSubscription | null;
  metadata?: Record<string, string>;
};

export type StripePrice = { id: string; unit_amount: number | null; currency: string; recurring: { interval: string; interval_count: number } | null };

// Newer Stripe API versions moved the period end onto the subscription items.
export function periodEnd(sub: StripeSubscription): string | null {
  const s = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  return s ? new Date(s * 1000).toISOString() : null;
}

export const stripe = {
  createCheckout: (params: Record<string, unknown>) => call<StripeCheckoutSession>("POST", "/checkout/sessions", params),
  getCheckout: (id: string) => call<StripeCheckoutSession>("GET", `/checkout/sessions/${encodeURIComponent(id)}?expand[]=subscription`),
  getSubscription: (id: string) => call<StripeSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`),
  createPortal: (params: Record<string, unknown>) => call<{ url: string }>("POST", "/billing_portal/sessions", params),
  getPrice: (id: string) => call<StripePrice>("GET", `/prices/${encodeURIComponent(id)}`),
};

// Checks the Stripe-Signature header on a webhook, so nobody else can fake
// "this company paid". Header looks like: t=1700000000,v1=abc...,v1=def...
export function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300): boolean {
  if (!header || !secret) return false;
  let t = "";
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((x) => x?.trim() ?? "");
    if (k === "t") t = v;
    if (k === "v1" && v) sigs.push(v);
  }
  const ts = Number(t);
  if (!t || !Number.isFinite(ts) || !sigs.length) return false;
  if (Math.abs(nowSec - ts) > toleranceSec) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex"), "utf8");
  return sigs.some((s) => {
    const b = Buffer.from(s, "utf8");
    return b.length === expected.length && timingSafeEqual(b, expected);
  });
}

export function priceLabel(p: StripePrice | null): string {
  if (!p || p.unit_amount === null) return "";
  const amount = (p.unit_amount / 100).toLocaleString("en-US", { style: "currency", currency: p.currency.toUpperCase(), minimumFractionDigits: p.unit_amount % 100 ? 2 : 0 });
  const iv = p.recurring ? (p.recurring.interval_count > 1 ? `every ${p.recurring.interval_count} ${p.recurring.interval}s` : `per ${p.recurring.interval}`) : "";
  return [amount, iv].filter(Boolean).join(" ");
}
