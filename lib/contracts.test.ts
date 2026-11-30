import { test } from "node:test";
import assert from "node:assert/strict";
import { blankContract, budgetFromEstimate, contractPrice, estimateTotals, lines, problemsBeforeSending, revisedContract, scaleSov, sovTotal, type GcContract } from "./contracts.ts";
import { createDemoRepo } from "./db/demo.ts";
import { acceptContract, listContracts, markSent, saveDraft } from "./contracts-store.ts";
import { loadProjectBilling } from "./payapps-store.ts";

const est = [
  { kind: "labor" as const, ref_id: null, description: "Journeyman", quantity: 100, unit: "hr", unit_cost: 70 },
  { kind: "material" as const, ref_id: null, description: "Wire", quantity: 1, unit: "lot", unit_cost: 1000 },
  { kind: "equipment" as const, ref_id: null, description: "Lift", quantity: 2, unit: "day", unit_cost: 200 },
  { kind: "other" as const, ref_id: null, description: "Sub", quantity: 1, unit: "lot", unit_cost: 500 },
];

test("estimate adds tax on materials, then overhead and profit on everything", () => {
  const t = estimateTotals(est, 10, 8);
  assert.equal(t.labor, 7000);
  assert.equal(t.laborHours, 100);
  assert.equal(t.materialTax, 80);
  assert.equal(t.cost, 7000 + 1000 + 80 + 400 + 500);
  assert.equal(t.markup, 898);
  assert.equal(t.price, 9878);
});

test("price is the estimate or the lump sum", () => {
  const base = { estimate: est, markup_pct: 10, material_tax_pct: 8, lump_sum: 12000 };
  assert.equal(contractPrice({ ...base, pricing: "estimate" }), 9878);
  assert.equal(contractPrice({ ...base, pricing: "lump_sum" }), 12000);
});

test("budget from the estimate is at cost, materials with tax", () => {
  assert.deepEqual(budgetFromEstimate(est, 8), { labor_hours: 100, labor_cost: 7000, material_cost: 1080, equipment_cost: 400, other_cost: 500 });
});

test("spreading the price keeps proportions and lands on the cent", () => {
  const out = scaleSov([{ item_no: "1", description: "a", amount: 1 }, { item_no: "2", description: "b", amount: 1 }, { item_no: "3", description: "c", amount: 1 }], 1000);
  assert.equal(sovTotal(out), 1000);
  assert.deepEqual(out.map((l) => l.amount), [333.33, 333.33, 333.34]);
});

test("can't send until scope, price and a matching schedule are there", () => {
  const c = { ...blankContract({ project: { id: "p", name: "Job", address: "", gc_name: "GC", gc_contact_name: "", gc_contact_email: "" }, number: 1001, taxPct: 0, markupPct: 10, today: "2026-11-30" }), id: "x", created_at: "" } as GcContract;
  assert.equal(problemsBeforeSending(c).length, 3);
  const ready = { ...c, scope: "All of it", pricing: "lump_sum" as const, lump_sum: 5000, sov: [{ item_no: "1", description: "Work", amount: 5000 }] };
  assert.deepEqual(problemsBeforeSending(ready), []);
  assert.match(problemsBeforeSending({ ...ready, sov: [{ item_no: "1", description: "Work", amount: 4000 }] })[0], /not the contract price/);
  assert.equal(c.valid_until, "2026-12-30");
});

test("change orders add to the contract sum once approved", () => {
  const r = revisedContract(100000, [{ status: "approved", total: 2000 }, { status: "billed", total: 500 }, { status: "submitted", total: 900 }, { status: "draft", total: 50 }]);
  assert.deepEqual(r, { original: 100000, approved: 2500, pending: 900, revised: 102500 });
});

test("inclusions and exclusions split one per line, bullets dropped", () => {
  assert.deepEqual(lines("- Permits\n\n* Bonds \n• Painting"), ["Permits", "Bonds", "Painting"]);
});

test("accepting a proposal sets up the job's billing, schedule of values and keeps an existing budget", async () => {
  const repo = createDemoRepo();
  const sent = (await listContracts(repo)).find((c) => c.status === "sent")!;
  assert.ok(sent, "the sample company has a proposal out for signature");
  assert.equal((await loadProjectBilling(repo, sent.project_id)).contract, null);
  const applied = await acceptContract(repo, sent, { name: "Jim Okafor", title: "PM", email: "", signature: null, method: "online", ip: "", date: "2026-11-30" });
  assert.deepEqual(applied, { billing: true, schedule: "set", budget: "kept" });
  const b = await loadProjectBilling(repo, sent.project_id);
  assert.equal(b.contract?.contract_amount, sent.contract_amount);
  assert.equal(sovTotal(b.sov.map((s) => ({ item_no: s.item_no, description: s.description, amount: s.scheduled_value }))), sent.contract_amount);
  await assert.rejects(acceptContract(repo, { ...sent, status: "sent" }, { name: "x", title: "", email: "", signature: null, method: "online", ip: "", date: "2026-11-30" }), /already accepted/);
  const other = (await listContracts(repo)).find((c) => c.status === "accepted" && c.project_id !== sent.project_id)!;
  await assert.rejects(acceptContract(repo, { ...other, id: sent.id }, { name: "x", title: "", email: "", signature: null, method: "paper", ip: "", date: "2026-11-30" }), /already accepted/);
});

test("a draft is priced on save and locked once sent", async () => {
  const repo = createDemoRepo();
  const draft = (await listContracts(repo)).find((c) => c.status === "draft")!;
  await saveDraft(repo, draft.id, { pricing: "lump_sum", lump_sum: 100000, sov: [{ item_no: "1", description: "All work", amount: 100000 }] });
  const sent = await markSent(repo, draft.id);
  assert.equal(sent.contract_amount, 100000);
  assert.ok(sent.share_token && sent.share_token.length > 20);
  await assert.rejects(saveDraft(repo, draft.id, { scope: "changed" }), /Only a draft/);
});
