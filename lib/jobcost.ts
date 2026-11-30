// Job cost vs. budget. Pure: budget, change orders, daily report hours and
// logged costs in; a category-by-category comparison out.

import { round2 } from "./pricing.ts";
import type { LaborRate } from "./types.ts";

export const CATEGORIES = ["labor", "material", "equipment", "other"] as const;
export type CostCategory = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<CostCategory, string> = { labor: "Labor", material: "Materials", equipment: "Equipment", other: "Subs and other" };

export type Budget = {
  id: string;
  project_id: string;
  labor_hours: number;
  labor_cost: number;
  material_cost: number;
  equipment_cost: number;
  other_cost: number;
};

export type CostEntry = {
  id: string;
  project_id: string;
  entry_date: string;
  category: CostCategory;
  description: string;
  vendor: string;
  amount: number;
};

type Crew = { labor_rate_id: string | null; classification: string; workers: number; hours: number; ot_hours: number };
type CoTicket = {
  labor: { labor_rate_id: string | null; description: string; workers: number; reg_hours: number; ot_hours: number; dt_hours: number }[];
  materials: { quantity: number; unit_cost: number | null }[];
  equipment: { quantity: number; rate: number | null }[];
  material_tax_pct: number;
};

export type CategoryLine = { category: CostCategory; budget: number; changeOrders: number; revised: number; actual: number; remaining: number; used: number };

export type JobCost = {
  lines: CategoryLine[];
  hours: { budget: number; changeOrders: number; revised: number; actual: number; used: number };
  total: CategoryLine;
  pctComplete: number | null; // from billing, 0-1
  projectedCost: number | null; // actual / % complete
  projectedOverrun: number | null; // projected - revised budget (positive = over)
  status: "no-budget" | "on-track" | "watch" | "over";
  missingCostRates: string[]; // classifications with hours but no cost rate
};

// Overtime is paid at time and a half; double time at 2x.
const OT = 1.5, DT = 2;

function costRate(rates: LaborRate[], id: string | null, name: string) {
  const r = rates.find((x) => x.id === id) ?? rates.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return r?.cost_rate ?? 0;
}

export function crewCost(crew: Crew[], rates: LaborRate[]) {
  let hours = 0, cost = 0;
  const missing = new Set<string>();
  for (const c of crew) {
    const h = c.workers * (c.hours + c.ot_hours);
    const rate = costRate(rates, c.labor_rate_id, c.classification);
    if (h > 0 && !rate) missing.add(c.classification);
    hours += h;
    cost += c.workers * (c.hours * rate + c.ot_hours * rate * OT);
  }
  return { hours: round2(hours), cost: round2(cost), missing: [...missing] };
}

// What approved change orders add to the budget, at your cost (no markup).
export function changeOrderCost(tickets: CoTicket[], rates: LaborRate[]) {
  let hours = 0, labor = 0, material = 0, equipment = 0;
  for (const t of tickets) {
    for (const l of t.labor) {
      const rate = costRate(rates, l.labor_rate_id, l.description);
      hours += l.workers * (l.reg_hours + l.ot_hours + l.dt_hours);
      labor += l.workers * (l.reg_hours * rate + l.ot_hours * rate * OT + l.dt_hours * rate * DT);
    }
    const m = t.materials.reduce((s, x) => s + x.quantity * (x.unit_cost ?? 0), 0);
    material += m * (1 + (t.material_tax_pct || 0) / 100);
    equipment += t.equipment.reduce((s, x) => s + x.quantity * (x.rate ?? 0), 0);
  }
  return { hours: round2(hours), labor: round2(labor), material: round2(material), equipment: round2(equipment), other: 0 };
}

export function computeJobCost(
  budget: Budget | null, coCost: ReturnType<typeof changeOrderCost>, labor: ReturnType<typeof crewCost>,
  entries: CostEntry[], pctComplete: number | null,
): JobCost {
  const b = budget ?? { labor_hours: 0, labor_cost: 0, material_cost: 0, equipment_cost: 0, other_cost: 0 };
  const entered = (c: CostCategory) => round2(entries.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0));
  const row = (category: CostCategory, budgetAmt: number, co: number, actual: number): CategoryLine => {
    const revised = round2(budgetAmt + co);
    return { category, budget: budgetAmt, changeOrders: co, revised, actual, remaining: round2(revised - actual), used: revised ? actual / revised : 0 };
  };
  const lines = [
    row("labor", b.labor_cost, coCost.labor, round2(labor.cost + entered("labor"))),
    row("material", b.material_cost, coCost.material, entered("material")),
    row("equipment", b.equipment_cost, coCost.equipment, entered("equipment")),
    row("other", b.other_cost, coCost.other, entered("other")),
  ];
  const sum = (f: (l: CategoryLine) => number) => round2(lines.reduce((s, l) => s + f(l), 0));
  const totalRevised = sum((l) => l.revised), totalActual = sum((l) => l.actual);
  const total: CategoryLine = {
    category: "other", budget: sum((l) => l.budget), changeOrders: sum((l) => l.changeOrders), revised: totalRevised,
    actual: totalActual, remaining: round2(totalRevised - totalActual), used: totalRevised ? totalActual / totalRevised : 0,
  };
  const revisedHours = round2(b.labor_hours + coCost.hours);
  const hours = { budget: b.labor_hours, changeOrders: coCost.hours, revised: revisedHours, actual: labor.hours, used: revisedHours ? labor.hours / revisedHours : 0 };

  const projectedCost = pctComplete && pctComplete > 0.02 ? round2(totalActual / pctComplete) : null;
  const projectedOverrun = projectedCost !== null ? round2(projectedCost - totalRevised) : null;
  let status: JobCost["status"] = "on-track";
  if (!budget || totalRevised <= 0) status = "no-budget";
  else if (total.used > 1 || (projectedOverrun !== null && projectedOverrun > totalRevised * 0.05)) status = "over";
  else if (projectedOverrun !== null && projectedOverrun > 0) status = "watch";
  else if (pctComplete === null && total.used > 0.9) status = "watch";
  return { lines, hours, total, pctComplete, projectedCost, projectedOverrun, status, missingCostRates: labor.missing };
}

export const STATUS_LABEL: Record<JobCost["status"], [string, string]> = {
  "no-budget": ["No budget", "bg-gray-100 text-gray-700"],
  "on-track": ["On track", "bg-brand-soft text-brand-dark"],
  watch: ["Watch", "bg-warn-soft text-warn"],
  over: ["Over budget", "bg-bad-soft text-bad"],
};
