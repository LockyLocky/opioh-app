// Loads the sample company (Copperhawk Electric) into your real Supabase project,
// with a login you choose, so you can click around with realistic data.
//
//   npm run seed -- demo@yourdomain.com SomePassword123
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
// Safe to run more than once: each run makes a fresh sample company.

import { createClient } from "@supabase/supabase-js";
import { buildSeedData } from "../lib/seed-data.ts";
import { priceTicket } from "../lib/pricing.ts";
import { DEMO_SIGNATURE } from "../lib/demo-signature.ts";
import { buildAddonSeed, resolveAddonSeedAsync } from "../lib/seed-addons.ts";

const [email, password] = process.argv.slice(2);
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const url = rawUrl ? new URL(rawUrl).origin : undefined;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
if (!email || !password || password.length < 8) throw new Error("Usage: npm run seed -- you@example.com password-of-8-or-more");

const sb = createClient(url, key, { auth: { persistSession: false } });
const must = <T>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as NonNullable<T>;
};

const s = buildSeedData();

// Login
let userId: string;
const created = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Demo Owner" } });
if (created.data.user) userId = created.data.user.id;
else {
  const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
  const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
  if (!u) throw new Error(created.error?.message ?? "Could not create login");
  userId = u.id;
  await sb.auth.admin.updateUserById(userId, { password });
  // Move this login off any earlier sample company.
  await sb.from("company_members").delete().eq("user_id", userId);
}

const company = must(await sb.from("companies").insert(s.company).select("id").single(), "company");
const cid = company.id as string;
// Free access, so the sample login can click around and change things.
// (Fails quietly if 0004_billing.sql hasn't been run yet.)
await sb.from("companies").update({ billing_status: "comp" }).eq("id", cid);
must(await sb.from("company_members").insert({ company_id: cid, user_id: userId, email, full_name: "Demo Owner", role: "owner" }), "member");

const ins = async (table: string, rows: object[]) =>
  must(await sb.from(table).insert(rows.map((r) => ({ ...r, company_id: cid }))).select("id"), table).map((r: { id: string }) => r.id);
const ids: Record<string, string[]> = {
  l: await ins("labor_rates", s.laborRates),
  m: await ins("materials", s.materials),
  e: await ins("equipment", s.equipment),
  p: await ins("projects", s.projects),
};
const ref = (x: string | null) => (x ? ids[x[0]][Number(x.slice(1))] : null);

const ticketIds: string[] = [];
for (const t of s.tickets) {
  const markups = {
    labor_markup_pct: s.company.labor_markup_pct, material_markup_pct: s.company.material_markup_pct,
    equipment_markup_pct: s.company.equipment_markup_pct, material_tax_pct: s.company.material_tax_pct,
  };
  const price = priceTicket(t, markups);
  const row = must(await sb.from("tickets").insert({
    company_id: cid, project_id: ref(t.project_id), number: t.number, co_number: t.co_number,
    work_date: t.work_date, title: t.title, description: t.description, gc_reference: t.gc_reference,
    status: t.status, ...markups, total: price.total, needs_pricing: price.needsPricing,
    gc_signer_name: t.gc_signer_name, gc_signature: t.gc_signer_name ? DEMO_SIGNATURE : null,
    signed_at: t.signed_at, submitted_at: t.submitted_at, approved_at: t.approved_at, billed_at: t.billed_at,
    exported_at: t.status === "billed" ? t.billed_at : null,
    created_by: userId, created_by_name: t.created_by_name, created_at: t.created_at,
  }).select("id").single(), "ticket");
  ticketIds.push(row.id);
  const base = (i: number) => ({ ticket_id: row.id, company_id: cid, position: i });
  if (t.labor.length) must(await sb.from("ticket_labor").insert(t.labor.map((l, i) => ({ ...base(i), ...l, labor_rate_id: ref(l.labor_rate_id) }))), "labor");
  if (t.materials.length) must(await sb.from("ticket_materials").insert(t.materials.map((l, i) => ({ ...base(i), ...l, material_id: ref(l.material_id) }))), "materials");
  if (t.equipment.length) must(await sb.from("ticket_equipment").insert(t.equipment.map((l, i) => ({ ...base(i), ...l, equipment_id: ref(l.equipment_id) }))), "equipment");
}

// Add-on features: contracts, reminders, daily reports, pay apps, job cost, lien waivers.
// Each run gets its own contract signing links (they must be unique).
const fresh = (r: Record<string, unknown>) => (r.share_token ? { ...r, share_token: `${r.share_token}-${crypto.randomUUID().slice(0, 8)}` } : r);
await resolveAddonSeedAsync(buildAddonSeed(s), { ...ids, t: ticketIds }, async (table, rows) =>
  must(await sb.from(table).insert(rows.map((r) => ({ ...(table === "contracts" ? fresh(r) : r), company_id: cid }))).select("id"), table).map((r: { id: string }) => r.id));

console.log(`Done. Sign in as ${email} to see "${s.company.name}" with ${s.tickets.length} sample tickets.`);
