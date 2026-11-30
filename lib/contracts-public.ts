import "server-only";
import { isDemo } from "./db/index.ts";
import { createDemoRepo } from "./db/demo.ts";
import { createSupabaseRepo } from "./db/supabase.ts";
import { readOnlyRepo } from "./db/readonly.ts";
import { supabaseAdmin } from "./supabase/admin.ts";
import { WRITABLE, paywallOn, toBillingStatus } from "./billing.ts";
import type { Repo } from "./db/repo.ts";
import type { GcContract } from "./contracts.ts";
import type { Company, SessionInfo } from "./types.ts";

// The GC's signing page has no login: the long random link is the key. It
// finds one contract by its link, on the server, and gives back storage for
// that contract's company only.

export type PublicContract = {
  contract: GcContract;
  company: Company;
  repo: Repo;
  sample: boolean; // the made-up sample company: look, don't sign
  canSign: boolean; // false when the subscriber's account is lapsed
};

const TOKEN = /^[\w-]{8,80}$/;

class Blocked extends Error {}

function fromDemoStore(token: string, sample: boolean): Promise<PublicContract | null> {
  const base = createDemoRepo();
  const repo = sample ? readOnlyRepo(base, () => { throw new Blocked("This is a sample proposal, so it can't be signed."); }) : base;
  return Promise.all([repo.list<GcContract>("contracts", { share_token: token }), repo.getCompany()]).then(([rows, company]) =>
    rows[0] ? { contract: rows[0], company, repo, sample, canSign: !sample } : null);
}

export async function findPublicContract(token: string): Promise<PublicContract | null> {
  if (!TOKEN.test(token)) return null;
  if (isDemo()) return fromDemoStore(token, false);

  const admin = supabaseAdmin();
  const { data: row } = await admin.from("contracts").select("company_id").eq("share_token", token).maybeSingle();
  if (!row) return token.startsWith("sample-") ? fromDemoStore(token, true) : null;
  const companyId = row.company_id as string;
  const { data: company } = await admin.from("companies").select("*").eq("id", companyId).single();
  if (!company) return null;
  // Same rule as the rest of the app: a company can change data only while its subscription is live.
  const status = toBillingStatus((company as Record<string, unknown>).billing_status ?? "comp");
  const canSign = !paywallOn() || WRITABLE.includes(status) || (company as Record<string, unknown>).billing_status === undefined;

  // Storage for this one company, acting as its owner (every query is filtered by company_id).
  const session = { userId: "gc-signing-page", email: "", fullName: "GC signing page", role: "owner", company: { id: companyId } } as unknown as SessionInfo;
  const repo = createSupabaseRepo(admin, session);
  const contract = (await repo.list<GcContract>("contracts", { share_token: token }))[0];
  if (!contract) return null;
  // Only what the page and the notice email need, never prices or billing details.
  const k = company as Company;
  const safe = { id: k.id, name: k.name, address: k.address, phone: k.phone, license_no: k.license_no, reminder_reply_to: k.reminder_reply_to ?? "" } as Company;
  return { contract, company: safe, repo, sample: false, canSign };
}

export const isBlocked = (e: unknown) => e instanceof Blocked;
