import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { crewTotals, getReport } from "@/lib/daily-reports";
import { PhotoUploader } from "@/components/PhotoUploader";
import { StatusBadge } from "@/components/StatusBadge";
import { coNo, num, shortDate, ticketNo } from "@/lib/format";
import { deleteReport, deleteReportPhoto, uploadReportPhoto } from "../actions";

export const metadata = { title: "Daily report" };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { session, repo } = await getContext();
  const r = await getReport(repo, id);
  if (!r) notFound();
  const [projects, tickets] = await Promise.all([repo.listProjects(), repo.listTickets()]);
  const project = projects.find((p) => p.id === r.project_id);
  const sameDay = tickets.filter((t) => t.project_id === r.project_id && t.work_date === r.report_date);
  const totals = crewTotals(r.crew);
  const temps = [r.temp_high !== null && `High ${r.temp_high}°F`, r.temp_low !== null && `Low ${r.temp_low}°F`].filter(Boolean).join(", ");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {sp.saved && <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">Saved.</p>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted"><Link href="/reports" className="hover:text-ink">Daily reports</Link> /</p>
          <h1 className="h1">{new Date(r.report_date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</h1>
          <p className="text-sm text-muted">{project?.name} · {project?.gc_name} · by {r.created_by_name || "unknown"}</p>
        </div>
        <div className="flex gap-2">
          <a href={`/reports/${r.id}/pdf`} target="_blank" className="btn-secondary">PDF</a>
          <Link href={`/reports/${r.id}/edit`} className="btn-secondary">Edit</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Crew" value={num(totals.workers)} />
        <Stat label="Man-hours" value={num(totals.manHours)} />
        <Stat label="Weather" value={r.weather || "-"} sub={temps} />
        <Stat label="Hours lost" value={num(r.delay_hours)} warn={r.delay_hours > 0} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="card overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 font-bold sm:px-5">Crew</h2>
            {r.crew.length === 0 ? <p className="p-4 text-sm text-muted sm:px-5">No crew listed.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted"><th className="px-4 py-2 font-medium sm:px-5"></th><th className="px-2 py-2 text-right font-medium">People</th><th className="px-2 py-2 text-right font-medium">Hrs</th><th className="px-2 py-2 text-right font-medium">OT</th><th className="px-4 py-2 text-right font-medium sm:px-5">Man-hrs</th></tr></thead>
                <tbody>
                  {r.crew.map((c, i) => (
                    <tr key={i} className="border-t border-line/70 align-top">
                      <td className="px-4 py-2 sm:px-5">{c.classification}{c.names && <span className="block text-xs text-muted">{c.names}</span>}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{num(c.workers)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{num(c.hours)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{num(c.ot_hours)}</td>
                      <td className="px-4 py-2 text-right tabular-nums sm:px-5">{num(c.workers * (c.hours + c.ot_hours))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Notes title="Work performed" text={r.work_performed} />
          <Notes title="Delays and problems" text={r.delays} warn />
          <Notes title="Deliveries and equipment" text={r.deliveries} />
          <Notes title="Inspections, visitors and meetings" text={r.visitors} />
          <Notes title="Safety" text={r.safety} />

          <div className="card p-4 sm:p-5">
            <h2 className="mb-3 font-bold">Photos</h2>
            {r.photos.length > 0 && (
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {r.photos.map((p) => (
                  <figure key={p.id} className="overflow-hidden rounded-lg border border-line">
                    <a href={p.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.caption || "Site photo"} className="aspect-[4/3] w-full object-cover" />
                    </a>
                    <figcaption className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-muted">
                      <span className="truncate">{p.caption}</span>
                      <form action={deleteReportPhoto}>
                        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="photo_id" value={p.id} />
                        <button className="text-bad">Remove</button>
                      </form>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            <PhotoUploader ticketId={r.id} upload={uploadReportPhoto} />
          </div>
        </div>

        <div className="space-y-5">
          <div className="card p-4 sm:p-5">
            <h2 className="mb-1 font-bold">T&amp;M tickets this day</h2>
            <p className="mb-3 text-xs text-muted">Extra work logged on this project for the same date.</p>
            {sameDay.length === 0 ? <p className="text-sm text-muted">None.</p> : (
              <ul className="space-y-2 text-sm">
                {sameDay.map((t) => (
                  <li key={t.id}>
                    <Link href={`/tickets/${t.id}`} className="font-medium hover:text-brand">{coNo(t.co_number) || ticketNo(t.number)} {t.title}</Link>
                    <div><StatusBadge status={t.status} /></div>
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/tickets/new?project=${r.project_id}`} className="btn-secondary btn-sm mt-3">+ T&amp;M ticket</Link>
          </div>
          <p className="text-xs text-muted">Logged {shortDate(r.created_at)}.</p>
          {isAdmin(session) && (
            <form action={deleteReport}>
              <input type="hidden" name="id" value={r.id} />
              <button className="text-sm text-bad hover:underline">Delete this report</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`card p-3 ${warn ? "border-warn/40 bg-warn-soft" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 truncate text-lg font-bold">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Notes({ title, text, warn }: { title: string; text: string; warn?: boolean }) {
  if (!text) return null;
  return (
    <div className={`card p-4 sm:p-5 ${warn ? "border-warn/40" : ""}`}>
      <h2 className="mb-1 font-bold">{title}</h2>
      <p className="whitespace-pre-line text-sm">{text}</p>
    </div>
  );
}
