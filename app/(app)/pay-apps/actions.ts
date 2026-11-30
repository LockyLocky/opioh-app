"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { blankContract, createPayApp, deletePayApp, getPayApp, saveContract, savePayAppEntries, saveSchedule, submitPayApp } from "@/lib/payapps-store";
import { onPayAppPaid, onPayAppSubmitted } from "@/lib/lien-hooks";

export type FormState = { error?: string; ok?: string };

const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const money = (v: unknown) => {
  const x = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
};
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v, 10)) ? s(v, 10) : null);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can work on pay applications.");
  return ctx;
}

const refresh = (projectId: string, appId?: string) => {
  revalidatePath("/pay-apps");
  revalidatePath(`/pay-apps/project/${projectId}`);
  if (appId) revalidatePath(`/pay-apps/${appId}`);
  revalidatePath("/board");
};

export async function saveContractAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const projectId = s(f.get("project_id"), 64);
  const pct = money(f.get("retainage_pct"));
  if (pct < 0 || pct > 20) return { error: "Retainage should be between 0% and 20%." };
  await saveContract(repo, {
    ...blankContract(projectId),
    contract_amount: Math.max(0, money(f.get("contract_amount"))), retainage_pct: pct,
    contract_date: date(f.get("contract_date")), owner_name: s(f.get("owner_name"), 160), owner_address: s(f.get("owner_address"), 240),
    architect: s(f.get("architect"), 160), billing_contact: s(f.get("billing_contact"), 160),
  });
  refresh(projectId);
  return { ok: "Saved." };
}

export async function saveScheduleAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const projectId = s(f.get("project_id"), 64);
  let rows: { id?: string; item_no: string; description: string; scheduled_value: number }[];
  try {
    rows = (JSON.parse(String(f.get("payload") ?? "[]")) as Record<string, unknown>[]).slice(0, 300).map((r) => ({
      id: s(r.id, 64) || undefined, item_no: s(r.item_no, 20), description: s(r.description, 200), scheduled_value: money(r.scheduled_value),
    })).filter((r) => r.description);
  } catch {
    return { error: "Couldn't read the schedule. Please try again." };
  }
  try {
    await saveSchedule(repo, projectId, rows);
  } catch (e) {
    unstable_rethrow(e); // the sample company redirects to the subscribe page
    return { error: e instanceof Error ? e.message : "Couldn't save." };
  }
  refresh(projectId);
  return { ok: "Schedule of values saved." };
}

export async function startPayApp(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const projectId = s(f.get("project_id"), 64);
  let id: string;
  try {
    id = await createPayApp(repo, projectId, { today: today(), final: f.get("final") === "1" });
  } catch (e) {
    unstable_rethrow(e); // the sample company redirects to the subscribe page
    return { error: e instanceof Error ? e.message : "Couldn't start the pay application." };
  }
  refresh(projectId);
  redirect(`/pay-apps/${id}`);
}

export async function savePayApp(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  let payload: { period_to: string; application_date: string; retainage_pct: number; notes: string; lines: { sov_line_id: string; this_period: number; stored: number }[] };
  try {
    const raw = JSON.parse(String(f.get("payload") ?? "{}")) as Record<string, unknown>;
    payload = {
      period_to: date(raw.period_to) ?? today(), application_date: date(raw.application_date) ?? today(),
      retainage_pct: Math.min(20, Math.max(0, money(raw.retainage_pct))), notes: s(raw.notes, 1000),
      lines: (Array.isArray(raw.lines) ? (raw.lines as Record<string, unknown>[]) : []).map((l) => ({
        sov_line_id: s(l.sov_line_id, 64), this_period: money(l.this_period), stored: Math.max(0, money(l.stored)),
      })),
    };
  } catch {
    return { error: "Couldn't read the form. Please try again." };
  }
  const p = await getPayApp(repo, id);
  if (!p) return { error: "That pay application no longer exists." };
  // Can't bill more than the line is worth.
  for (const l of payload.lines) {
    const c = p.computed.lines.find((x) => x.sov.id === l.sov_line_id);
    if (c && c.previous + l.this_period + l.stored > c.scheduled + 0.005) return { error: `"${c.sov.description}" would be billed past 100%. Lower this period or stored materials.` };
    if (c && c.previous + l.this_period < -0.005) return { error: `"${c.sov.description}" would go below zero.` };
  }
  try {
    const { lines, ...header } = payload;
    await savePayAppEntries(repo, id, header, lines);
  } catch (e) {
    unstable_rethrow(e); // the sample company redirects to the subscribe page
    return { error: e instanceof Error ? e.message : "Couldn't save." };
  }
  refresh(p.app.project_id, id);
  return { ok: "Saved." };
}

export async function submitPayAppAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const p = await getPayApp(repo, id);
  if (!p) return;
  await submitPayApp(repo, id);
  await onPayAppSubmitted(repo, id);
  refresh(p.app.project_id, id);
}

export async function markPaidAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const p = await getPayApp(repo, id);
  if (!p || p.app.status === "draft") return { error: "Submit it first." };
  const amount = money(f.get("amount_paid"));
  if (amount <= 0) return { error: "Enter the amount received." };
  await repo.update("pay_apps", id, { status: "paid", amount_paid: amount, paid_at: date(f.get("paid_at")) ?? today() });
  await onPayAppPaid(repo, id);
  refresh(p.app.project_id, id);
  return { ok: "Recorded." };
}

export async function reopenPayApp(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const p = await getPayApp(repo, id);
  if (!p || !p.isLatest) return;
  await repo.update("pay_apps", id, { status: "draft", submitted_at: null, paid_at: null, amount_paid: null });
  refresh(p.app.project_id, id);
}

export async function deletePayAppAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const p = await getPayApp(repo, id);
  if (!p) return;
  await deletePayApp(repo, id);
  refresh(p.app.project_id);
  redirect(`/pay-apps/project/${p.app.project_id}`);
}
