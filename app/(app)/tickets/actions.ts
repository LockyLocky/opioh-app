"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { sendReminder } from "@/lib/reminders-run";
import { STATUSES, type EquipmentLine, type LaborLine, type MaterialLine, type Status, type TicketInput } from "@/lib/types";

export type FormState = { error?: string; ok?: string };

const n = (v: unknown, max = 1_000_000) => {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0;
};
const price = (v: unknown) => (v === null || v === undefined || v === "" ? null : n(v));
const s = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);

function parseInput(raw: unknown): TicketInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const labor: LaborLine[] = arr(r.labor)
    .map((l) => ({
      labor_rate_id: l.labor_rate_id ? s(l.labor_rate_id, 64) : null,
      description: s(l.description, 120), workers: n(l.workers, 500),
      reg_hours: n(l.reg_hours, 24), ot_hours: n(l.ot_hours, 24), dt_hours: n(l.dt_hours, 24),
      reg_rate: n(l.reg_rate), ot_rate: n(l.ot_rate), dt_rate: n(l.dt_rate),
    }))
    .filter((l) => l.description && l.workers > 0 && l.reg_hours + l.ot_hours + l.dt_hours > 0);
  const materials: MaterialLine[] = arr(r.materials)
    .map((m) => ({
      material_id: m.material_id ? s(m.material_id, 64) : null, description: s(m.description, 200),
      quantity: n(m.quantity), unit: s(m.unit, 16) || "ea", unit_cost: price(m.unit_cost),
    }))
    .filter((m) => m.description && m.quantity > 0);
  const equipment: EquipmentLine[] = arr(r.equipment)
    .map((e) => ({
      equipment_id: e.equipment_id ? s(e.equipment_id, 64) : null, description: s(e.description, 200),
      quantity: n(e.quantity), unit: s(e.unit, 16) || "hr", rate: price(e.rate),
    }))
    .filter((e) => e.description && e.quantity > 0);
  const date = s(r.work_date, 10);
  return {
    project_id: s(r.project_id, 64),
    work_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    title: s(r.title, 160), description: s(r.description, 5000), gc_reference: s(r.gc_reference, 80),
    labor, materials, equipment,
  };
}

export async function saveTicket(_: FormState, form: FormData): Promise<FormState> {
  const { session, repo } = await getContext();
  let input: TicketInput;
  try {
    input = parseInput(JSON.parse(String(form.get("payload") ?? "{}")));
  } catch {
    return { error: "Something went wrong reading the form. Please try again." };
  }
  if (!input.project_id) return { error: "Pick a project." };
  if (!input.title) return { error: "Give the ticket a short title, like \"Relocate 6 receptacles\"." };
  if (!input.labor.length && !input.materials.length && !input.equipment.length)
    return { error: "Add at least one line of labor, material or equipment." };

  const id = s(form.get("id"), 64);
  if (!id) {
    const newId = await repo.createTicket(input);
    revalidatePath("/board");
    redirect(`/tickets/${newId}?saved=1`);
  }

  const existing = await repo.getTicket(id);
  if (!existing) return { error: "That ticket no longer exists." };
  if (existing.status === "draft") {
    await repo.updateTicket(id, input);
  } else {
    // After the GC signs, the quantities are locked. The office can still fill in prices.
    if (!isAdmin(session)) return { error: "Only the office can change a ticket after the GC signs it." };
    if (existing.status === "approved" || existing.status === "billed")
      return { error: "This change order is already approved. Move it back first if it really needs a change." };
    await repo.updateTicket(id, {
      project_id: existing.project_id,
      work_date: existing.work_date,
      title: input.title || existing.title,
      description: input.description,
      gc_reference: input.gc_reference,
      labor: existing.labor.map((l, i) => ({ ...l, reg_rate: input.labor[i]?.reg_rate ?? l.reg_rate, ot_rate: input.labor[i]?.ot_rate ?? l.ot_rate, dt_rate: input.labor[i]?.dt_rate ?? l.dt_rate })),
      materials: existing.materials.map((m, i) => ({ ...m, unit_cost: input.materials[i] ? input.materials[i].unit_cost : m.unit_cost })),
      equipment: existing.equipment.map((e, i) => ({ ...e, rate: input.equipment[i] ? input.equipment[i].rate : e.rate })),
    });
  }
  revalidatePath("/board");
  redirect(`/tickets/${id}?saved=1`);
}

export async function signTicket(_: FormState, form: FormData): Promise<FormState> {
  const { repo } = await getContext();
  const id = s(form.get("id"), 64);
  const signer = s(form.get("signer_name"), 120);
  const sig = String(form.get("signature") ?? "");
  if (!signer) return { error: "Please type the name of the person signing." };
  if (!sig.startsWith("data:image/png;base64,") || sig.length < 2000) return { error: "Please sign in the box." };
  if (sig.length > 400_000) return { error: "That signature is too large. Clear it and sign again." };
  const t = await repo.getTicket(id);
  if (!t) return { error: "That ticket no longer exists." };
  if (t.status !== "draft") return { error: "This ticket is already signed." };
  await repo.signTicket(id, signer, sig);
  revalidatePath("/board");
  redirect(`/tickets/${id}?signed=1`);
}

export async function setTicketStatus(form: FormData) {
  const { session, repo } = await getContext();
  const id = s(form.get("id"), 64);
  const status = s(form.get("status"), 20) as Status;
  if (!STATUSES.includes(status)) throw new Error("Unknown status");
  if (!isAdmin(session)) throw new Error("Only the office can move change orders between stages.");
  await repo.setStatus(id, status);
  revalidatePath("/board");
  revalidatePath(`/tickets/${id}`);
}

export async function uploadPhoto(_: FormState, form: FormData): Promise<FormState> {
  const { repo } = await getContext();
  const id = s(form.get("id"), 64);
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return { error: "Photos must be JPG or PNG." };
  if (file.size > 3_500_000) return { error: "That photo is too large. Try again; it should shrink automatically." };
  const t = await repo.getTicket(id);
  if (!t) return { error: "That ticket no longer exists." };
  await repo.addPhoto(id, new Uint8Array(await file.arrayBuffer()), file.type === "image/png" ? "image/png" : "image/jpeg", s(form.get("caption"), 200));
  revalidatePath(`/tickets/${id}`);
  return {};
}

export async function deletePhoto(form: FormData) {
  const { repo } = await getContext();
  const id = s(form.get("id"), 64);
  await repo.deletePhoto(id, s(form.get("photo_id"), 64));
  revalidatePath(`/tickets/${id}`);
}

export async function deleteTicket(form: FormData) {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) throw new Error("Only the office can delete tickets.");
  await repo.deleteTicket(s(form.get("id"), 64));
  revalidatePath("/board");
  redirect("/tickets");
}

export async function sendReminderNow(_: FormState, form: FormData): Promise<FormState> {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return { error: "Only the office can email the GC." };
  const id = s(form.get("id"), 64);
  const r = await sendReminder(repo, session.company, id, "manual");
  revalidatePath(`/tickets/${id}`);
  return r.ok ? { ok: r.detail } : { error: r.detail };
}

export async function setRemindersPaused(form: FormData) {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) throw new Error("Only the office can change follow-ups.");
  const id = s(form.get("id"), 64);
  await repo.setRemindersPaused(id, form.get("paused") === "1");
  revalidatePath(`/tickets/${id}`);
}
