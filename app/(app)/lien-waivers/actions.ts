"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { WAIVER_TYPES, type WaiverType } from "@/lib/lien-forms";
import { newWaiver, saveLienInfo, type LienWaiver, type WaiverStatus } from "@/lib/lien-store";

export type FormState = { error?: string; ok?: string };

const s = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const amt = (f: FormData, k: string) => {
  const x = Number(s(f, k).replace(/[$,\s]/g, ""));
  return Number.isFinite(x) ? Math.max(0, Math.round(x * 100) / 100) : 0;
};
const date = (f: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s(f, k, 10)) ? s(f, k, 10) : null);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can work on lien waivers.");
  return ctx;
}

const refresh = (projectId: string, id?: string) => {
  revalidatePath("/lien-waivers");
  revalidatePath(`/lien-waivers/project/${projectId}`);
  if (id) revalidatePath(`/lien-waivers/${id}`);
  revalidatePath("/billing");
};

export async function saveLienInfoAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const project_id = s(f, "project_id", 64);
  const row = {
    project_id, owner_name: s(f, "owner_name", 160), owner_address: s(f, "owner_address", 240), apn: s(f, "apn", 40),
    residential: f.get("residential") === "on", direct_with_owner: f.get("direct_with_owner") === "on",
    first_furnished: date(f, "first_furnished"), last_furnished: date(f, "last_furnished"), completion_date: date(f, "completion_date"),
    noc_recorded: date(f, "noc_recorded"), nrl_delivered: date(f, "nrl_delivered"), lien_recorded: date(f, "lien_recorded"),
    paid_in_full: f.get("paid_in_full") === "on",
  };
  if (row.first_furnished && row.last_furnished && row.last_furnished < row.first_furnished) return { error: "Your last day of work can't be before your first." };
  await saveLienInfo(repo, row);
  refresh(project_id);
  return { ok: "Saved. Deadlines updated." };
}

export async function createWaiverAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo, session } = await adminContext();
  const projectId = s(f, "project_id", 64);
  const type = s(f, "waiver_type") as WaiverType;
  if (!WAIVER_TYPES.includes(type)) return { error: "Pick a waiver form." };
  const direction = s(f, "direction") === "received" ? "received" : "given";
  const project = (await repo.listProjects()).find((p) => p.id === projectId);
  if (!project) return { error: "That job no longer exists." };
  const id = await newWaiver(repo, project, session.company.name, {
    direction, waiver_type: type, payment_amount: amt(f, "payment_amount"),
    claimant: direction === "received" ? s(f, "claimant", 160) : session.company.name,
    pay_app_id: s(f, "pay_app_id", 64) || null,
  });
  refresh(projectId);
  redirect(`/lien-waivers/${id}`);
}

export async function saveWaiverAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const id = s(f, "id", 64);
  const w = await repo.get<LienWaiver>("lien_waivers", id);
  if (!w) return { error: "That waiver no longer exists." };
  if (w.direction === "given" && w.status !== "draft") return { error: "This waiver has been signed and sent, so it can't be changed. Mark it as a draft again first if it wasn't really sent." };
  const type = s(f, "waiver_type") as WaiverType;
  await repo.update("lien_waivers", id, {
    waiver_type: WAIVER_TYPES.includes(type) ? type : w.waiver_type,
    claimant: s(f, "claimant", 160), customer: s(f, "customer", 160),
    property_name: s(f, "property_name", 160), property_location: s(f, "property_location", 240),
    invoice_ref: s(f, "invoice_ref", 120), payment_amount: amt(f, "payment_amount"),
    payment_period: s(f, "payment_period", 120), disputed_amount: amt(f, "disputed_amount"),
    waiver_date: date(f, "waiver_date"), signer_name: s(f, "signer_name", 120), signer_title: s(f, "signer_title", 120),
    notes: s(f, "notes", 1000),
  });
  refresh(w.project_id, id);
  return { ok: "Saved." };
}

export async function setWaiverStatusAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f, "id", 64);
  const w = await repo.get<LienWaiver>("lien_waivers", id);
  if (!w) return;
  const status = s(f, "status") as WaiverStatus;
  if (!["draft", "sent", "received"].includes(status)) return;
  await repo.update("lien_waivers", id, { status, status_date: status === "draft" ? null : today() });
  refresh(w.project_id, id);
}

export async function deleteWaiverAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f, "id", 64);
  const w = await repo.get<LienWaiver>("lien_waivers", id);
  if (!w) return;
  await repo.remove("lien_waivers", id);
  refresh(w.project_id);
  redirect(`/lien-waivers/project/${w.project_id}`);
}
