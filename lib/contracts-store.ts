import { blankContract as blankBilling, saveContract as saveBillingContract, saveSchedule, type Contract as BillingContract } from "./payapps-store.ts";
import { blankContract, budgetFromEstimate, contractNo, contractPrice, problemsBeforeSending, revisedContract, type GcContract } from "./contracts.ts";
import type { Repo } from "./db/repo.ts";
import type { Project, Ticket, TicketSummary } from "./types.ts";

// Reading and writing original contracts, and turning an accepted one into
// the job's billing setup: contract sum and schedule of values for pay apps,
// the budget for job cost, and the owner for lien deadlines and waivers.

export async function listContracts(repo: Repo) {
  return repo.list<GcContract>("contracts", {}, "-number");
}

// For pages outside Contracts: an empty list (and a log line) if the
// contracts table isn't there yet because 0005_contracts.sql hasn't been run.
export async function listContractsSafe(repo: Repo): Promise<GcContract[]> {
  try {
    return await listContracts(repo);
  } catch (e) {
    console.error("contracts: run supabase/migrations/0005_contracts.sql?", e instanceof Error ? e.message : e);
    return [];
  }
}

export async function getContract(repo: Repo, id: string) {
  return repo.get<GcContract>("contracts", id);
}

export async function createContract(repo: Repo, project: Project, opts: { taxPct: number; markupPct: number; signer: { name: string; title: string }; today: string }) {
  const all = await listContracts(repo);
  // Reuse the wording of your latest contract, so edits to the terms carry forward.
  const latest = all[0];
  const row = blankContract({
    project, number: Math.max(1000, ...all.map((c) => c.number)) + 1, taxPct: opts.taxPct, markupPct: latest?.markup_pct ?? opts.markupPct,
    terms: latest?.terms, signer: latest ? { name: latest.sub_signer_name, title: latest.sub_signer_title } : opts.signer, today: opts.today,
  });
  // Owner details may already be on the job's billing setup.
  const billing = (await repo.list<BillingContract>("project_contracts", { project_id: project.id }))[0];
  if (billing) Object.assign(row, { owner_name: billing.owner_name, owner_address: billing.owner_address, architect: billing.architect, retainage_pct: billing.retainage_pct });
  if (latest) {
    row.exclusions = latest.exclusions;
    row.clarifications = latest.clarifications;
    row.payment_terms = latest.payment_terms;
  }
  const [id] = await repo.insert("contracts", [{ ...row, created_at: new Date().toISOString() }]);
  return id;
}

export async function saveDraft(repo: Repo, id: string, patch: Partial<GcContract>) {
  const c = await getContract(repo, id);
  if (!c) throw new Error("That contract no longer exists.");
  if (c.status !== "draft") throw new Error("Only a draft can be changed. Revise it first.");
  const next = { ...c, ...patch };
  await repo.update("contracts", id, { ...patch, contract_amount: contractPrice(next) });
}

const token = () => {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString("base64url");
};

// Locks the draft and makes the link the GC signs at.
export async function markSent(repo: Repo, id: string) {
  const c = await getContract(repo, id);
  if (!c) throw new Error("That contract no longer exists.");
  if (c.status === "accepted") throw new Error("This contract is already accepted.");
  const problems = problemsBeforeSending(c);
  if (problems.length) throw new Error(problems[0]);
  const patch = { status: "sent", sent_at: c.status === "sent" && c.sent_at ? c.sent_at : new Date().toISOString(), share_token: c.share_token ?? token(), contract_amount: contractPrice(c) };
  await repo.update("contracts", id, patch);
  return { ...c, ...patch } as GcContract;
}

// Back to a draft to change it. The same link shows "being revised" until it's sent again.
export async function reviseContract(repo: Repo, id: string) {
  const c = await getContract(repo, id);
  if (!c || c.status === "accepted") throw new Error("An accepted contract can't be revised. Use a change order for changes.");
  await repo.update("contracts", id, { status: "draft", declined_at: null, decline_reason: "", viewed_at: null });
}

export async function deleteContract(repo: Repo, id: string) {
  const c = await getContract(repo, id);
  if (!c) return;
  if (c.status === "accepted") throw new Error("An accepted contract can't be deleted.");
  await repo.remove("contracts", id);
}

export type Acceptance = {
  name: string;
  title: string;
  email: string;
  signature: string | null;
  method: "online" | "paper";
  ip: string;
  date: string; // YYYY-MM-DD
};

export async function acceptContract(repo: Repo, stale: GcContract, a: Acceptance) {
  // Read it again: the GC may have pressed the button twice, or it was revised meanwhile.
  const c = await getContract(repo, stale.id);
  if (!c) throw new Error("This proposal no longer exists.");
  if (c.status === "accepted") throw new Error("This contract is already accepted.");
  const problems = problemsBeforeSending(c);
  if (problems.length) throw new Error(problems[0]);
  if (a.method === "online" && c.status !== "sent") throw new Error("This proposal is being revised. Ask for the latest version.");
  if (c.valid_until && a.method === "online" && a.date > c.valid_until) throw new Error("This proposal has expired. Ask for an updated one.");
  const other = (await repo.list<GcContract>("contracts", { project_id: c.project_id, status: "accepted" })).find((x) => x.id !== c.id);
  if (other) throw new Error("This job already has an accepted contract. Use a change order to add to it.");
  const acceptedAt = a.method === "paper" ? new Date(a.date + "T12:00:00Z").toISOString() : new Date().toISOString();
  const patch = {
    status: "accepted", accepted_at: acceptedAt, gc_signer_name: a.name, gc_signer_title: a.title, gc_signer_email: a.email,
    gc_signature: a.signature, accept_method: a.method, accept_ip: a.ip, contract_amount: contractPrice(c), share_token: c.share_token ?? token(),
  };
  await repo.update("contracts", c.id, patch);
  return applyContract(repo, { ...c, ...patch } as GcContract, a.date);
}

export async function declineContract(repo: Repo, stale: GcContract, reason: string) {
  const c = await getContract(repo, stale.id);
  if (!c || c.status !== "sent") throw new Error("Only a proposal that's out for signature can be declined.");
  await repo.update("contracts", c.id, { status: "declined", declined_at: new Date().toISOString(), decline_reason: reason });
}

export type Applied = { billing: boolean; schedule: "set" | "kept"; budget: "set" | "kept" | "none" };

// Sets the job up from an accepted contract. Anything already billed or
// budgeted by hand is kept, and the result says so.
export async function applyContract(repo: Repo, c: GcContract, date: string): Promise<Applied> {
  const price = contractPrice(c);
  const existing = (await repo.list<BillingContract>("project_contracts", { project_id: c.project_id }))[0];
  await saveBillingContract(repo, {
    ...blankBilling(c.project_id),
    ...(existing ?? {}),
    contract_amount: price, retainage_pct: c.retainage_pct, contract_date: date,
    owner_name: c.owner_name || existing?.owner_name || "", owner_address: c.owner_address || existing?.owner_address || "",
    architect: c.architect || existing?.architect || "", billing_contact: existing?.billing_contact || c.gc_contact_name,
  });
  const billing = (await repo.list<BillingContract>("project_contracts", { project_id: c.project_id }))[0];
  if (billing) await repo.update("project_contracts", billing.id, { contract_id: c.id });

  // The schedule of values, unless pay applications have already been made on this job.
  const apps = await repo.list<{ id: string }>("pay_apps", { project_id: c.project_id });
  let schedule: Applied["schedule"] = "kept";
  if (!apps.length) {
    await saveSchedule(repo, c.project_id, c.sov.map((l) => ({ item_no: l.item_no, description: l.description, scheduled_value: l.amount })));
    schedule = "set";
  }

  // The estimate becomes the job budget, unless one was already set.
  let budget: Applied["budget"] = "none";
  if (c.estimate.length) {
    const has = (await repo.list<{ id: string }>("project_budgets", { project_id: c.project_id }))[0];
    if (has) budget = "kept";
    else {
      await repo.insert("project_budgets", [{ project_id: c.project_id, ...budgetFromEstimate(c.estimate, c.material_tax_pct) }]);
      budget = "set";
    }
  }
  await repo.update("contracts", c.id, { applied_at: new Date().toISOString() });
  return { billing: true, schedule, budget };
}

// Replaces the job budget with the estimate (when one was already there).
export async function setBudgetFromEstimate(repo: Repo, c: GcContract) {
  const row = { project_id: c.project_id, ...budgetFromEstimate(c.estimate, c.material_tax_pct) };
  const has = (await repo.list<{ id: string }>("project_budgets", { project_id: c.project_id }))[0];
  if (has) await repo.update("project_budgets", has.id, row);
  else await repo.insert("project_budgets", [row]);
}

// The contract sum with change orders on the job.
export function contractSum(c: GcContract, tickets: TicketSummary[]) {
  return revisedContract(c.contract_amount, tickets.filter((t) => t.project_id === c.project_id));
}

// For a change order: the contract sum before it, when the job has an accepted contract.
export async function coContractSum(repo: Repo, t: Pick<Ticket, "id" | "project_id" | "co_number" | "status">) {
  if (t.status === "draft") return null;
  const [contracts, all] = await Promise.all([listContractsSafe(repo), repo.listTickets()]);
  const k = contracts.find((c) => c.project_id === t.project_id && c.status === "accepted");
  if (!k) return null;
  const before = all.filter((x) => x.project_id === t.project_id && x.id !== t.id && (x.status === "approved" || x.status === "billed") && (x.co_number ?? 0) < (t.co_number ?? Infinity))
    .reduce((s, x) => s + x.total, 0);
  return { no: contractNo(k.number), original: k.contract_amount, before: Math.round(before * 100) / 100 };
}
