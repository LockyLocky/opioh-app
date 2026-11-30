"use server";

import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";

export type FormState = { error?: string; ok?: string };

const s = (f: FormData, k: string, max = 120) => String(f.get(k) ?? "").trim().slice(0, max);

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can export to accounting.");
  return ctx;
}

export async function markExported(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const ids = f.getAll("id").map(String).filter(Boolean).slice(0, 500);
  if (!ids.length) return { error: "Nothing to mark." };
  const undo = f.get("undo") === "1";
  await repo.setExported(ids, undo ? null : new Date().toISOString());
  let billed = 0;
  if (!undo && f.get("also_billed") !== null) {
    for (const id of ids) {
      const t = await repo.getTicket(id);
      if (t?.status === "approved") { await repo.setStatus(id, "billed"); billed++; }
    }
  }
  revalidatePath("/export");
  revalidatePath("/board");
  if (undo) return { ok: `${ids.length} change order${ids.length === 1 ? "" : "s"} marked as not exported.` };
  return { ok: `Marked ${ids.length} as exported${billed ? `, and moved ${billed} to Billed` : ""}.` };
}

export async function saveAccounting(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const days = Math.round(Number(s(f, "acct_terms_days")));
  await repo.updateCompany({
    acct_ar_account: s(f, "acct_ar_account") || "Accounts Receivable",
    acct_income_account: s(f, "acct_income_account") || "Construction Income",
    acct_item_name: s(f, "acct_item_name") || "Change Order",
    acct_terms_days: Number.isFinite(days) && days >= 0 ? Math.min(days, 180) : 30,
  });
  revalidatePath("/export");
  return { ok: "Saved." };
}
