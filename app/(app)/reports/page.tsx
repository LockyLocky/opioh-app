import Link from "next/link";
import { getContext } from "@/lib/db";
import { listReports } from "@/lib/daily-reports";
import { num, shortDate } from "@/lib/format";

export const metadata = { title: "Daily reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const sp = await searchParams;
  const { repo } = await getContext();
  const [reports, projects] = await Promise.all([listReports(repo, sp.project || undefined), repo.listProjects()]);
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="h1">Daily reports</h1>
          <p className="text-sm text-muted">Crew, hours, weather, delays and photos for each day on site. Your record if a change order is ever disputed.</p>
        </div>
        <Link href={`/reports/new${sp.project ? `?project=${sp.project}` : ""}`} className="btn-primary shrink-0">+ Daily report</Link>
      </div>
      {projects.length > 1 && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="text-muted">Project:</span>
          <Link href="/reports" className={!sp.project ? "font-semibold" : "text-muted hover:text-ink"}>All</Link>
          {projects.map((p) => (
            <Link key={p.id} href={`/reports?project=${p.id}`} className={sp.project === p.id ? "font-semibold" : "text-muted hover:text-ink"}>{p.name}</Link>
          ))}
        </div>
      )}
      <div className="card divide-y divide-line">
        {reports.length === 0 && <p className="p-6 text-center text-sm text-muted">No daily reports yet.</p>}
        {reports.map((r) => (
          <Link key={r.id} href={`/reports/${r.id}`} className="flex items-center gap-3 p-4 hover:bg-paper/60">
            <div className="w-14 shrink-0 text-center">
              <p className="text-xs font-semibold uppercase text-muted">{new Date(r.report_date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })}</p>
              <p className="text-lg font-bold leading-tight">{new Date(r.report_date + "T12:00:00").getDate()}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{projectName(r.project_id)}</p>
              <p className="truncate text-sm text-muted">{r.work_performed || "No notes"}</p>
              <p className="mt-0.5 text-xs text-muted">
                {shortDate(r.report_date)} · {r.workers} on crew · {num(r.manHours)} man-hours{r.weather && <> · {r.weather}</>} · {r.created_by_name}
              </p>
            </div>
            {r.delay_hours > 0 || r.delays ? <span className="badge shrink-0 bg-warn-soft text-warn">Delay{r.delay_hours ? ` ${num(r.delay_hours)}h` : ""}</span> : null}
          </Link>
        ))}
      </div>
    </div>
  );
}
