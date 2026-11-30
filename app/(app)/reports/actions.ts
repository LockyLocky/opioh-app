"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { deleteReport as removeReport, getReport, saveReport as storeReport } from "@/lib/daily-reports";
import type { CrewLine, DailyReportInput } from "@/lib/types";

export type FormState = { error?: string; ok?: string };

const s = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const n = (v: unknown, max = 1000) => {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0;
};
const temp = (v: unknown) => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const x = Math.round(Number(v));
  return Number.isFinite(x) && x > -60 && x < 140 ? x : null;
};

function parse(raw: unknown): DailyReportInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const crew: CrewLine[] = (Array.isArray(r.crew) ? (r.crew as Record<string, unknown>[]) : [])
    .map((c) => ({
      labor_rate_id: c.labor_rate_id ? s(c.labor_rate_id, 64) : null,
      classification: s(c.classification, 120), workers: n(c.workers, 500),
      hours: n(c.hours, 24), ot_hours: n(c.ot_hours, 24), names: s(c.names, 400),
    }))
    .filter((c) => c.classification && c.workers > 0);
  const date = s(r.report_date, 10);
  return {
    project_id: s(r.project_id, 64),
    report_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    weather: s(r.weather, 120), temp_high: temp(r.temp_high), temp_low: temp(r.temp_low),
    work_performed: s(r.work_performed, 5000), delays: s(r.delays, 3000), delay_hours: n(r.delay_hours, 24),
    deliveries: s(r.deliveries, 2000), visitors: s(r.visitors, 2000), safety: s(r.safety, 2000),
    crew,
  };
}

export async function saveReport(_: FormState, form: FormData): Promise<FormState> {
  const { session, repo } = await getContext();
  let input: DailyReportInput;
  try {
    input = parse(JSON.parse(String(form.get("payload") ?? "{}")));
  } catch {
    return { error: "Something went wrong reading the form. Please try again." };
  }
  if (!input.project_id) return { error: "Pick a project." };
  if (!input.crew.length && !input.work_performed) return { error: "Add your crew or say what work was done." };
  const id = s(form.get("id"), 64) || null;
  if (id && !(await getReport(repo, id))) return { error: "That report no longer exists." };
  const saved = await storeReport(repo, session, id, input);
  revalidatePath("/reports");
  redirect(`/reports/${saved}?saved=1`);
}

export async function uploadReportPhoto(_: FormState, form: FormData): Promise<FormState> {
  const { repo } = await getContext();
  const id = s(form.get("id"), 64);
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return { error: "Photos must be JPG or PNG." };
  if (file.size > 3_500_000) return { error: "That photo is too large." };
  if (!(await repo.get("daily_reports", id))) return { error: "That report no longer exists." };
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  const path = await repo.putFile(`reports/${id}`, new Uint8Array(await file.arrayBuffer()), type);
  await repo.insert("daily_report_photos", [{ report_id: id, storage_path: path, caption: s(form.get("caption"), 200), created_at: new Date().toISOString() }]);
  revalidatePath(`/reports/${id}`);
  return {};
}

export async function deleteReportPhoto(form: FormData) {
  const { repo } = await getContext();
  const id = s(form.get("id"), 64);
  const photo = await repo.get<{ id: string; storage_path: string; report_id: string }>("daily_report_photos", s(form.get("photo_id"), 64));
  if (photo && photo.report_id === id) {
    await repo.removeFiles([photo.storage_path]);
    await repo.remove("daily_report_photos", photo.id);
  }
  revalidatePath(`/reports/${id}`);
}

export async function deleteReport(form: FormData) {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) throw new Error("Only the office can delete daily reports.");
  await removeReport(repo, s(form.get("id"), 64));
  revalidatePath("/reports");
  redirect("/reports");
}
