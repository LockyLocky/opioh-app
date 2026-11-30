// Original contracts: the proposal a subcontractor builds for a GC (scope,
// inclusions and exclusions, price, schedule of values, retainage, terms),
// which becomes the job's base contract once the GC accepts it. Change orders
// then add to it. Pure, so it's tested.

import { round2 } from "./pricing.ts";

export const CONTRACT_STATUSES = ["draft", "sent", "accepted", "declined"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const ESTIMATE_KINDS = ["labor", "material", "equipment", "other"] as const;
export type EstimateKind = (typeof ESTIMATE_KINDS)[number];

// One line of your cost estimate. Labor is hours at your cost per hour,
// materials and equipment at price-book cost. Never shown to the GC.
export type EstimateLine = {
  kind: EstimateKind;
  ref_id: string | null; // the price-book row it came from, if any
  description: string;
  quantity: number;
  unit: string;
  unit_cost: number;
};

// One line of the schedule of values the GC sees and you bill against.
export type ContractSovLine = { item_no: string; description: string; amount: number };

export type Pricing = "estimate" | "lump_sum";

export type GcContract = {
  id: string;
  project_id: string;
  number: number;
  title: string;
  status: ContractStatus;
  // Who and where, copied from the project so the document doesn't change later.
  project_name: string;
  project_address: string;
  gc_name: string;
  gc_contact_name: string;
  gc_contact_email: string;
  owner_name: string;
  owner_address: string;
  architect: string;
  // The deal
  scope: string;
  inclusions: string; // one per line
  exclusions: string; // one per line
  clarifications: string;
  start_date: string | null;
  completion_date: string | null;
  schedule_notes: string;
  pricing: Pricing;
  lump_sum: number;
  markup_pct: number; // overhead and profit on the estimate
  material_tax_pct: number;
  estimate: EstimateLine[];
  sov: ContractSovLine[];
  contract_amount: number; // the price, saved so lists don't recompute
  retainage_pct: number;
  payment_terms: string;
  terms: string;
  valid_until: string | null;
  sub_signer_name: string;
  sub_signer_title: string;
  // Sending and acceptance
  share_token: string | null;
  sent_at: string | null;
  viewed_at: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  decline_reason: string;
  gc_signer_name: string;
  gc_signer_title: string;
  gc_signer_email: string;
  gc_signature: string | null; // PNG data URL
  accept_method: "online" | "paper" | null;
  accept_ip: string;
  applied_at: string | null; // when it was set up as the job's contract
  created_at: string;
};

export const contractNo = (n: number) => `P-${n}`;

export const STATUS_LABEL: Record<ContractStatus, [string, string]> = {
  draft: ["Draft", "bg-gray-100 text-gray-700"],
  sent: ["Sent to GC", "bg-amber-50 text-amber-800"],
  accepted: ["Accepted", "bg-brand-soft text-brand-dark"],
  declined: ["Declined", "bg-bad-soft text-bad"],
};

export const lines = (text: string) => text.split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean);

export type EstimateTotals = {
  labor: number;
  laborHours: number;
  material: number;
  materialTax: number;
  equipment: number;
  other: number;
  cost: number; // everything, including tax on materials
  markup: number;
  price: number; // cost + overhead and profit
};

export function estimateTotals(estimate: EstimateLine[], markupPct: number, taxPct: number): EstimateTotals {
  const sumOf = (k: EstimateKind) => round2(estimate.filter((l) => l.kind === k).reduce((s, l) => s + (l.quantity || 0) * (l.unit_cost || 0), 0));
  const labor = sumOf("labor"), material = sumOf("material"), equipment = sumOf("equipment"), other = sumOf("other");
  const laborHours = round2(estimate.filter((l) => l.kind === "labor").reduce((s, l) => s + (l.quantity || 0), 0));
  const materialTax = round2((material * (taxPct || 0)) / 100);
  const cost = round2(labor + material + materialTax + equipment + other);
  const markup = round2((cost * (markupPct || 0)) / 100);
  return { labor, laborHours, material, materialTax, equipment, other, cost, markup, price: round2(cost + markup) };
}

// The contract price: the estimate with overhead and profit, or the lump sum you typed.
export function contractPrice(c: Pick<GcContract, "pricing" | "lump_sum" | "estimate" | "markup_pct" | "material_tax_pct">): number {
  if (c.pricing === "lump_sum") return round2(Math.max(0, c.lump_sum || 0));
  return estimateTotals(c.estimate, c.markup_pct, c.material_tax_pct).price;
}

export const sovTotal = (sov: ContractSovLine[]) => round2(sov.reduce((s, l) => s + (l.amount || 0), 0));

// The job budget the estimate implies, for job cost vs. budget.
export function budgetFromEstimate(estimate: EstimateLine[], taxPct: number) {
  const t = estimateTotals(estimate, 0, taxPct);
  return {
    labor_hours: t.laborHours,
    labor_cost: t.labor,
    material_cost: round2(t.material + t.materialTax),
    equipment_cost: t.equipment,
    other_cost: t.other,
  };
}

// What still has to be filled in before the GC can see it.
export function problemsBeforeSending(c: GcContract): string[] {
  const out: string[] = [];
  const price = contractPrice(c);
  if (!c.scope.trim()) out.push("Describe the scope of work.");
  if (price <= 0) out.push(c.pricing === "lump_sum" ? "Enter the contract price." : "Add estimate lines, or switch to a lump sum price.");
  if (!c.sov.length) out.push("Add at least one schedule of values line.");
  else if (Math.abs(sovTotal(c.sov) - price) > 0.005) out.push(`The schedule of values adds up to ${fmt(sovTotal(c.sov))}, not the contract price of ${fmt(price)}.`);
  if (c.sov.some((l) => !l.description.trim())) out.push("Every schedule of values line needs a description.");
  if (!c.gc_name.trim()) out.push("Name the general contractor.");
  return out;
}

const fmt = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

// Splits the price across the schedule lines in proportion to what they are
// now (or evenly), with the rounding cents on the last line.
export function scaleSov(sov: ContractSovLine[], price: number): ContractSovLine[] {
  if (!sov.length) return sov;
  const total = sovTotal(sov);
  const out = sov.map((l) => ({ ...l, amount: round2(total > 0 ? (l.amount / total) * price : price / sov.length) }));
  const diff = round2(price - sovTotal(out));
  out[out.length - 1].amount = round2(out[out.length - 1].amount + diff);
  return out;
}

// The contract sum as change orders come in (the G701 / G702 math).
export function revisedContract(original: number, tickets: { status: string; total: number }[]) {
  const approved = round2(tickets.filter((t) => t.status === "approved" || t.status === "billed").reduce((s, t) => s + t.total, 0));
  const pending = round2(tickets.filter((t) => t.status === "signed" || t.status === "submitted").reduce((s, t) => s + t.total, 0));
  return { original: round2(original), approved, pending, revised: round2(original + approved) };
}

// Default wording, reviewed by an attorney. Each company can edit its own copy,
// and the app still says it is not legal advice for a specific job.
export const DEFAULT_PAYMENT_TERMS = (retainage: number) =>
  `Progress billing monthly against the schedule of values above, on a pay application (G702 / G703 layout) submitted by the 25th of each month. ` +
  `Payment is due within 30 days of submission, or within 10 days after the Contractor is paid by the Owner, whichever is sooner. ` +
  `Retainage of ${retainage}% may be held from each progress payment and is due with final payment at completion. ` +
  `Late payments may accrue interest as allowed by Nevada law.`;

export const DEFAULT_TERMS = [
  "1. This proposal is based on the plans, specifications and addenda listed in the scope above. Work not described here is excluded.",
  "2. Changes to the scope, schedule or conditions will be priced as change orders, either lump sum or time and materials at our current rates and markups. Work on a change starts once it is authorized in writing, which includes a signed time and material ticket.",
  "3. Delays, acceleration, out-of-sequence work or extra mobilizations caused by others will be treated as a change.",
  "4. The Contractor will provide reasonable access, a clean and ready work area, power and water, and adequate laydown and storage space on site.",
  "5. Permits and inspection fees for our work are included only if listed in the inclusions. Utility company fees and charges are excluded unless listed.",
  "6. Material prices are held until the proposal's valid-until date. If the start of work is delayed past that date, prices may be updated for documented increases.",
  "7. We carry general liability, automobile and workers' compensation insurance and will provide certificates on request.",
  "8. We keep our lien rights under Nevada law (NRS Chapter 108) and will provide lien waivers in the statutory form with each payment.",
  "9. If the Contractor uses its own subcontract form, the scope, price, inclusions, exclusions and clarifications in this proposal are attached to it and control where they differ.",
].join("\n");

// A fresh draft for a job.
export function blankContract(p: {
  project: { id: string; name: string; address: string; gc_name: string; gc_contact_name: string; gc_contact_email: string };
  number: number;
  taxPct: number;
  markupPct: number;
  terms?: string;
  signer?: { name: string; title: string };
  today: string;
}): Omit<GcContract, "id" | "created_at"> {
  const valid = new Date(p.today + "T12:00:00Z");
  valid.setUTCDate(valid.getUTCDate() + 30);
  return {
    project_id: p.project.id, number: p.number, title: p.project.name.slice(0, 160), status: "draft",
    project_name: p.project.name, project_address: p.project.address,
    gc_name: p.project.gc_name, gc_contact_name: p.project.gc_contact_name, gc_contact_email: p.project.gc_contact_email,
    owner_name: "", owner_address: "", architect: "",
    scope: "", inclusions: "", exclusions: "", clarifications: "",
    start_date: null, completion_date: null, schedule_notes: "",
    pricing: "estimate", lump_sum: 0, markup_pct: p.markupPct, material_tax_pct: p.taxPct, estimate: [], sov: [], contract_amount: 0,
    retainage_pct: 5, payment_terms: DEFAULT_PAYMENT_TERMS(5), terms: p.terms || DEFAULT_TERMS,
    valid_until: valid.toISOString().slice(0, 10),
    sub_signer_name: p.signer?.name ?? "", sub_signer_title: p.signer?.title ?? "",
    share_token: null, sent_at: null, viewed_at: null, accepted_at: null, declined_at: null, decline_reason: "",
    gc_signer_name: "", gc_signer_title: "", gc_signer_email: "", gc_signature: null, accept_method: null, accept_ip: "", applied_at: null,
  };
}
