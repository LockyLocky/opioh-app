import { changeOrderCost, computeJobCost, crewCost, type Budget, type CostEntry, type JobCost } from "./jobcost.ts";
import { loadProjectBilling } from "./payapps-store.ts";
import type { Repo } from "./db/repo.ts";
import type { CrewLine, LaborRate, Ticket } from "./types.ts";

type CrewRow = CrewLine & { id: string; report_id: string };
type ReportRow = { id: string; project_id: string; report_date: string };

export type ProjectJobCost = JobCost & {
  budget: Budget | null;
  entries: CostEntry[];
  byClass: { classification: string; hours: number }[];
  weekly: { week: string; hours: number }[]; // Monday of each week, last 8 weeks with hours
  coCount: number;
};

// Monday of the week, YYYY-MM-DD.
const weekOf = (iso: string) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

export async function loadJobCost(repo: Repo, projectId: string, shared?: { rates: LaborRate[]; reports: ReportRow[]; crew: CrewRow[] }): Promise<ProjectJobCost> {
  const [budgets, entries, rates, reports, crew, tickets, billing] = await Promise.all([
    repo.list<Budget>("project_budgets", { project_id: projectId }),
    repo.list<CostEntry>("job_cost_entries", { project_id: projectId }, "-entry_date"),
    shared?.rates ?? repo.listCatalog("labor"),
    shared?.reports ?? repo.list<ReportRow>("daily_reports"),
    shared?.crew ?? repo.list<CrewRow>("daily_report_crew"),
    repo.listTickets(),
    loadProjectBilling(repo, projectId),
  ]);
  const myReports = reports.filter((r) => r.project_id === projectId);
  const dateOf = new Map(myReports.map((r) => [r.id, r.report_date]));
  const myCrew = crew.filter((c) => dateOf.has(c.report_id));

  const cos = tickets.filter((t) => t.project_id === projectId && (t.status === "approved" || t.status === "billed"));
  const coTickets = (await Promise.all(cos.map((t) => repo.getTicket(t.id)))).filter((t): t is Ticket => !!t);

  // % complete from billing: base contract work billed to date / original contract.
  const last = billing.computed[billing.computed.length - 1];
  let pct: number | null = null;
  if (last && billing.contract && billing.contract.contract_amount > 0) {
    const base = last.lines.filter((l) => !l.sov.ticket_id).reduce((s, l) => s + l.completed, 0);
    pct = Math.min(1, base / billing.contract.contract_amount);
  }

  const jc = computeJobCost(budgets[0] ?? null, changeOrderCost(coTickets, rates), crewCost(myCrew, rates), entries, pct);

  const byClassMap = new Map<string, number>();
  const weekMap = new Map<string, number>();
  for (const c of myCrew) {
    const h = c.workers * (c.hours + c.ot_hours);
    byClassMap.set(c.classification, (byClassMap.get(c.classification) ?? 0) + h);
    const w = weekOf(dateOf.get(c.report_id)!);
    weekMap.set(w, (weekMap.get(w) ?? 0) + h);
  }
  return {
    ...jc, budget: budgets[0] ?? null, entries, coCount: coTickets.length,
    byClass: [...byClassMap].map(([classification, hours]) => ({ classification, hours })).sort((a, b) => b.hours - a.hours),
    weekly: [...weekMap].map(([week, hours]) => ({ week, hours })).sort((a, b) => a.week.localeCompare(b.week)).slice(-8),
  };
}

export async function loadAllJobCost(repo: Repo, projectIds: string[]) {
  const [rates, reports, crew] = await Promise.all([repo.listCatalog("labor"), repo.list<ReportRow>("daily_reports"), repo.list<CrewRow>("daily_report_crew")]);
  return Promise.all(projectIds.map(async (id) => ({ projectId: id, jc: await loadJobCost(repo, id, { rates, reports, crew }) })));
}
