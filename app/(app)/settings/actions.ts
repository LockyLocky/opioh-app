"use server";

import { unstable_rethrow } from "next/navigation";

import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import type { CatalogKind, Role } from "@/lib/types";

export type FormState = { error?: string; ok?: string };

const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const n = (f: FormData, k: string) => {
  const x = Number(String(f.get(k) ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

const int = (f: FormData, k: string, min: number, max: number, dflt: number) => {
  const x = Math.round(Number(String(f.get(k) ?? "").trim()));
  return Number.isFinite(x) && String(f.get(k) ?? "").trim() !== "" ? Math.min(max, Math.max(min, x)) : dflt;
};

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can change settings.");
  return ctx;
}

export async function saveCompany(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const name = s(f, "name", 120);
  if (!name) return { error: "Company name can't be blank." };
  await repo.updateCompany({
    name, address: s(f, "address"), phone: s(f, "phone", 40), license_no: s(f, "license_no", 80),
    labor_markup_pct: n(f, "labor_markup_pct"), material_markup_pct: n(f, "material_markup_pct"),
    equipment_markup_pct: n(f, "equipment_markup_pct"), material_tax_pct: n(f, "material_tax_pct"),
    co_terms: s(f, "co_terms", 2000),
    reminders_enabled: f.get("reminders_enabled") !== null,
    reminder_first_days: int(f, "reminder_first_days", 1, 90, 7),
    reminder_repeat_days: int(f, "reminder_repeat_days", 1, 90, 7),
    reminder_max: int(f, "reminder_max", 1, 10, 3),
    reminder_reply_to: s(f, "reminder_reply_to", 160),
  });
  revalidatePath("/", "layout");
  return { ok: "Saved. New tickets will use these markups; existing tickets keep theirs." };
}

export async function saveCatalog(f: FormData) {
  const { repo } = await adminContext();
  const kind = s(f, "kind") as CatalogKind;
  const id = s(f, "id", 64) || undefined;
  const name = s(f, "name", 160);
  if (!name) return;
  const active = f.get("active") !== null || !id;
  if (kind === "labor") await repo.saveCatalogItem("labor", { id, name, reg_rate: n(f, "reg_rate"), ot_rate: n(f, "ot_rate"), dt_rate: n(f, "dt_rate"), cost_rate: n(f, "cost_rate"), active });
  else if (kind === "material") await repo.saveCatalogItem("material", { id, name, unit: s(f, "unit", 16) || "ea", unit_cost: n(f, "unit_cost"), active });
  else if (kind === "equipment") await repo.saveCatalogItem("equipment", { id, name, unit: s(f, "unit", 16) || "hr", rate: n(f, "rate"), active });
  revalidatePath("/settings/rates");
}

export async function deleteCatalog(f: FormData) {
  const { repo } = await adminContext();
  await repo.deleteCatalogItem(s(f, "kind") as CatalogKind, s(f, "id", 64));
  revalidatePath("/settings/rates");
}

export async function saveProject(_: FormState, f: FormData): Promise<FormState> {
  const { session, repo } = await getContext();
  const id = s(f, "id", 64) || undefined;
  if (id && !isAdmin(session)) return { error: "Only the office can edit projects." };
  const name = s(f, "name", 160);
  if (!name) return { error: "Project name can't be blank." };
  await repo.saveProject({
    id, name, number: s(f, "number", 40), address: s(f, "address"), gc_name: s(f, "gc_name", 120),
    gc_contact_name: s(f, "gc_contact_name", 120), gc_contact_email: s(f, "gc_contact_email", 160),
    active: id ? f.get("active") !== null : true,
  });
  revalidatePath("/projects");
  return { ok: id ? "Saved." : "Project added." };
}

export async function addMember(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const email = s(f, "email", 160).toLowerCase();
  const full_name = s(f, "full_name", 120);
  const role = (["admin", "foreman"].includes(s(f, "role")) ? s(f, "role") : "foreman") as Role;
  const password = String(f.get("password") ?? "");
  if (!email.includes("@") || !full_name) return { error: "Name and email are required." };
  if (password.length < 8) return { error: "Temporary password must be at least 8 characters." };
  try {
    await repo.addMember({ email, full_name, role, password });
  } catch (e) {
    unstable_rethrow(e); // the sample company redirects to the subscribe page
    return { error: e instanceof Error ? e.message : "Could not add that person." };
  }
  revalidatePath("/settings/team");
  return { ok: `${full_name} can now sign in with ${email} and the temporary password you set.` };
}

export async function changeRole(f: FormData) {
  const { repo } = await adminContext();
  const role = s(f, "role") as Role;
  if (!["owner", "admin", "foreman"].includes(role)) return;
  await repo.updateMemberRole(s(f, "user_id", 64), role);
  revalidatePath("/settings/team");
}
