import type { Repo } from "./db/repo.ts";
import type { CrewLine, DailyReport, DailyReportInput, Photo, SessionInfo } from "./types.ts";

// Daily reports are stored in three add-on tables: the report, its crew lines and its photos.

type CrewRow = CrewLine & { id: string; report_id: string; position: number };
type PhotoRow = { id: string; report_id: string; storage_path: string; caption: string; created_at: string };

export type ReportSummary = DailyReport & { workers: number; manHours: number };
export type FullReport = DailyReport & { crew: CrewLine[]; photos: (Photo & { storage_path: string })[] };

export const crewTotals = (crew: Pick<CrewLine, "workers" | "hours" | "ot_hours">[]) => ({
  workers: crew.reduce((s, c) => s + (c.workers || 0), 0),
  manHours: crew.reduce((s, c) => s + (c.workers || 0) * ((c.hours || 0) + (c.ot_hours || 0)), 0),
});

const stripCrew = ({ id: _i, report_id: _r, position: _p, ...c }: CrewRow): CrewLine => { void _i; void _r; void _p; return c; };

export async function listReports(repo: Repo, projectId?: string): Promise<ReportSummary[]> {
  const [reports, crew] = await Promise.all([
    repo.list<DailyReport & { id: string }>("daily_reports", projectId ? { project_id: projectId } : {}, "-report_date"),
    repo.list<CrewRow>("daily_report_crew"),
  ]);
  return reports.map((r) => ({ ...r, ...crewTotals(crew.filter((c) => c.report_id === r.id)) }));
}

export async function getReport(repo: Repo, id: string): Promise<FullReport | null> {
  const r = await repo.get<DailyReport & { id: string }>("daily_reports", id);
  if (!r) return null;
  const [crew, photos] = await Promise.all([
    repo.list<CrewRow>("daily_report_crew", { report_id: id }, "position"),
    repo.list<PhotoRow>("daily_report_photos", { report_id: id }, "created_at"),
  ]);
  const urls = await repo.fileUrls(photos.map((p) => p.storage_path));
  return { ...r, crew: crew.map(stripCrew), photos: photos.map((p, i) => ({ id: p.id, url: urls[i], caption: p.caption, storage_path: p.storage_path })) };
}

// The crew from the most recent report on each project, to start a new report from.
export async function lastCrewByProject(repo: Repo): Promise<Record<string, CrewLine[]>> {
  const [reports, crew] = await Promise.all([repo.list<DailyReport & { id: string }>("daily_reports", {}, "-report_date"), repo.list<CrewRow>("daily_report_crew", {}, "position")]);
  const out: Record<string, CrewLine[]> = {};
  for (const r of reports) if (!out[r.project_id]) out[r.project_id] = crew.filter((c) => c.report_id === r.id).map(stripCrew);
  return out;
}

export async function saveReport(repo: Repo, session: SessionInfo, id: string | null, input: DailyReportInput): Promise<string> {
  const { crew, ...header } = input;
  let reportId = id;
  if (reportId) {
    await repo.update("daily_reports", reportId, header);
    await repo.removeWhere("daily_report_crew", { report_id: reportId });
  } else {
    [reportId] = await repo.insert("daily_reports", [{
      ...header, created_by: session.userId || null, created_by_name: session.fullName, created_at: new Date().toISOString(),
    }]);
  }
  if (crew.length) await repo.insert("daily_report_crew", crew.map((c, i) => ({ ...c, report_id: reportId, position: i })));
  return reportId!;
}

export async function deleteReport(repo: Repo, id: string) {
  const photos = await repo.list<PhotoRow>("daily_report_photos", { report_id: id });
  await repo.removeFiles(photos.map((p) => p.storage_path));
  await repo.removeWhere("daily_report_photos", { report_id: id });
  await repo.removeWhere("daily_report_crew", { report_id: id });
  await repo.remove("daily_reports", id);
}
