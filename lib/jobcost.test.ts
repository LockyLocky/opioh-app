import { test } from "node:test";
import assert from "node:assert/strict";
import { changeOrderCost, computeJobCost, crewCost } from "./jobcost.ts";
import type { LaborRate } from "./types.ts";

const rates: LaborRate[] = [
  { id: "j", name: "Journeyman", reg_rate: 115, ot_rate: 172.5, dt_rate: 230, cost_rate: 70, active: true },
  { id: "a", name: "Apprentice", reg_rate: 78, ot_rate: 117, dt_rate: 156, cost_rate: 0, active: true },
];

test("crew cost uses cost rates, OT at 1.5x, and flags missing rates", () => {
  const c = crewCost([
    { labor_rate_id: "j", classification: "Journeyman", workers: 2, hours: 8, ot_hours: 2 },
    { labor_rate_id: "a", classification: "Apprentice", workers: 1, hours: 8, ot_hours: 0 },
  ], rates);
  assert.equal(c.hours, 28);
  assert.equal(c.cost, 2 * (8 * 70 + 2 * 105));
  assert.deepEqual(c.missing, ["Apprentice"]);
});

test("change orders add their cost (with tax, no markup) to the budget", () => {
  const co = changeOrderCost([{
    labor: [{ labor_rate_id: "j", description: "Journeyman", workers: 1, reg_hours: 8, ot_hours: 0, dt_hours: 2 }],
    materials: [{ quantity: 100, unit_cost: 1 }, { quantity: 1, unit_cost: null }],
    equipment: [{ quantity: 1, rate: 185 }], material_tax_pct: 10,
  }], rates);
  assert.deepEqual(co, { hours: 10, labor: 560 + 280, material: 110, equipment: 185, other: 0 });
});

test("projects final cost from % complete and flags overruns", () => {
  const budget = { id: "b", project_id: "p", labor_hours: 1000, labor_cost: 70000, material_cost: 30000, equipment_cost: 5000, other_cost: 0 };
  const zero = { hours: 0, labor: 0, material: 0, equipment: 0, other: 0 };
  const labor = { hours: 600, cost: 42000, missing: [] };
  const entries = [{ id: "1", project_id: "p", entry_date: "2026-11-01", category: "material" as const, description: "", vendor: "", amount: 18000 }];
  const onTrack = computeJobCost(budget, zero, labor, entries, 0.6);
  assert.equal(onTrack.total.actual, 60000);
  assert.equal(onTrack.projectedCost, 100000);
  assert.equal(onTrack.status, "on-track");
  const behind = computeJobCost(budget, zero, labor, entries, 0.5);
  assert.equal(behind.projectedOverrun, 15000);
  assert.equal(behind.status, "over");
  assert.equal(computeJobCost(null, zero, labor, entries, 0.5).status, "no-budget");
});
