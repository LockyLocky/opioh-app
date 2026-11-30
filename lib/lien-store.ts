import { lienDeadlines, nextDeadline, type Deadline, type LienInfo } from "./lien.ts";
import { WAIVER_FORMS, type WaiverType } from "./lien-forms.ts";
import type { Contract } from "./payapps-store.ts";
import type { Repo } from "./db/repo.ts";
import type { Project } from "./types.ts";

// Reading and writing lien deadlines and lien waivers through the add-on tables.

export type WaiverDirection = "given" | "received"; // given = you waive to the GC; received = a supplier or sub waives to you
export type WaiverStatus = "draft" | "sent" | "received";

export type LienWaiver = {
  id: string;
  project_id: string;
  pay_app_id: string | null;
  direction: WaiverDirection;
  waiver_type: WaiverType;
  status: WaiverStatus;
  claimant: string; // who signs (the "undersigned")
  customer: string; // the undersigned's customer
  property_name: string;
  property_location: string;
  invoice_ref: string;
  payment_amount: number;
  payment_period: string;
  disputed_amount: number;
  waiver_date: string | null;
  signer_name: string;
  signer_title: string;
  notes: string;
  status_date: string | null;
  created_at: string;
};

export const STATUS_TEXT: Record<WaiverDirection, Record<WaiverStatus, [string, string]>> = {
  given: { draft: ["Draft", "bg-gray-100 text-gray-700"], sent: ["Signed and sent", "bg-brand-soft text-brand-dark"], received: ["Signed and sent", "bg-brand-soft text-brand-dark"] },
  received: { draft: ["Requested", "bg-warn-soft text-warn"], sent: ["Requested", "bg-warn-soft text-warn"], received: ["Received", "bg-brand-soft text-brand-dark"] },
};

const blankInfo = (projectId: string): Omit<LienInfo, "id"> => ({
  project_id: projectId, owner_name: "", owner_address: "", apn: "", residential: false, direct_with_owner: false,
  first_furnished: null, last_furnished: null, completion_date: null, noc_recorded: null, nrl_delivered: null, lien_recorded: null, paid_in_full: false,
});

export type ProjectLien = {
  info: LienInfo | null; // what's saved
  effective: LienInfo; // what's saved, with gaps filled from the contract and daily reports
  fromReports: { first: boolean; last: boolean }; // which dates came from daily reports
  reportRange: { first: string; last: string } | null;
  deadlines: Deadline[];
  next: Deadline | null;
};

type ReportRow = { id: string; project_id: string; report_date: string };

export function buildProjectLien(projectId: string, info: LienInfo | null, contract: Contract | null, reports: ReportRow[], today: string): ProjectLien {
  const dates = reports.filter((r) => r.project_id === projectId).map((r) => r.report_date).sort();
  const reportRange = dates.length ? { first: dates[0], last: dates[dates.length - 1] } : null;
  const base = info ?? { id: "", ...blankInfo(projectId) };
  const effective: LienInfo = {
    ...base,
    owner_name: base.owner_name || contract?.owner_name || "",
    owner_address: base.owner_address || contract?.owner_address || "",
    first_furnished: base.first_furnished ?? reportRange?.first ?? null,
    last_furnished: base.last_furnished ?? reportRange?.last ?? null,
  };
  const deadlines = lienDeadlines(effective, today);
  return {
    info, effective, reportRange, deadlines, next: nextDeadline(deadlines),
    fromReports: { first: !base.first_furnished && !!reportRange, last: !base.last_furnished && !!reportRange },
  };
}

export async function loadProjectLien(repo: Repo, projectId: string, today: string): Promise<ProjectLien> {
  const [infos, contracts, reports] = await Promise.all([
    repo.list<LienInfo>("project_lien_info", { project_id: projectId }),
    repo.list<Contract>("project_contracts", { project_id: projectId }),
    repo.list<ReportRow>("daily_reports", { project_id: projectId }),
  ]);
  return buildProjectLien(projectId, infos[0] ?? null, contracts[0] ?? null, reports, today);
}

export async function loadAllLien(repo: Repo, projectIds: string[], today: string) {
  const [infos, contracts, reports] = await Promise.all([
    repo.list<LienInfo>("project_lien_info"), repo.list<Contract>("project_contracts"), repo.list<ReportRow>("daily_reports"),
  ]);
  return projectIds.map((id) => ({
    projectId: id,
    lien: buildProjectLien(id, infos.find((i) => i.project_id === id) ?? null, contracts.find((c) => c.project_id === id) ?? null, reports, today),
  }));
}

export async function saveLienInfo(repo: Repo, row: Omit<LienInfo, "id">) {
  const existing = (await repo.list<LienInfo>("project_lien_info", { project_id: row.project_id }))[0];
  if (existing) await repo.update("project_lien_info", existing.id, row);
  else await repo.insert("project_lien_info", [row]);
}

// A new waiver with the blanks filled in from the job.
export async function newWaiver(
  repo: Repo, project: Project, companyName: string,
  w: Pick<LienWaiver, "direction" | "waiver_type"> & Partial<LienWaiver>,
): Promise<string> {
  const given = w.direction === "given";
  const row: Omit<LienWaiver, "id" | "created_at"> = {
    project_id: project.id, pay_app_id: null, status: "draft",
    claimant: given ? companyName : "", customer: given ? project.gc_name : companyName,
    property_name: project.name, property_location: project.address, invoice_ref: "",
    payment_amount: 0, payment_period: "", disputed_amount: 0, waiver_date: null,
    signer_name: "", signer_title: "", notes: "", status_date: null,
    ...w,
  };
  const [id] = await repo.insert("lien_waivers", [row]);
  return id;
}

export const waiverTitle = (w: Pick<LienWaiver, "waiver_type">) => WAIVER_FORMS[w.waiver_type].title.join(" ");
