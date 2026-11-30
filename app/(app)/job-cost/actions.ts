"use server";

import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { CATEGORIES, type Budget, type CostCategory } from "@/lib/jobcost";

export type FormState = { error?: string; ok?: string };

const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const amt = (f: FormData, k: string) => {
  const x = Number(s(f, k).replace(/[$,\s]/g, ""));
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
};

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can see job cost.");
  return ctx;
}

export async function saveBudget(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const project_id = s(f, "project_id", 64);
  const row = {
    project_id, labor_hours: Math.max(0, amt(f, "labor_hours")), labor_cost: Math.max(0, amt(f, "labor_cost")),
    material_cost: Math.max(0, amt(f, "material_cost")), equipment_cost: Math.max(0, amt(f, "equipment_cost")), other_cost: Math.max(0, amt(f, "other_cost")),
  };
  const existing = (await repo.list<Budget>("project_budgets", { project_id }))[0];
  if (existing) await repo.update("project_budgets", existing.id, row);
  else await repo.insert("project_budgets", [row]);
  revalidatePath(`/job-cost/${project_id}`);
  revalidatePath("/job-cost");
  return { ok: "Budget saved." };
}

export async function addCostEntry(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const project_id = s(f, "project_id", 64);
  const category = s(f, "category") as CostCategory;
  const amount = amt(f, "amount");
  if (!CATEGORIES.includes(category)) return { error: "Pick a category." };
  if (!amount) return { error: "Enter an amount." };
  const date = s(f, "entry_date", 10);
  await repo.insert("job_cost_entries", [{
    project_id, category, amount, entry_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    description: s(f, "description"), vendor: s(f, "vendor", 120),
  }]);
  revalidatePath(`/job-cost/${project_id}`);
  revalidatePath("/job-cost");
  return { ok: "Cost added." };
}

export async function deleteCostEntry(f: FormData) {
  const { repo } = await adminContext();
  const project_id = s(f, "project_id", 64);
  await repo.remove("job_cost_entries", s(f, "id", 64));
  revalidatePath(`/job-cost/${project_id}`);
  revalidatePath("/job-cost");
}
