import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { StatusBadge } from "@/components/StatusBadge";
import { coNo, money, shortDate, ticketNo } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/stages";
import { STATUSES, type Status } from "@/lib/types";

export const metadata = { title: "Tickets" };

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ status?: string; project?: string }> }) {
  const sp = await searchParams;
  const { session, repo } = await getContext();
  const admin = isAdmin(session);
  const [all, projects] = await Promise.all([repo.listTickets(), repo.listProjects()]);
  const status = STATUSES.includes(sp.status as Status) ? (sp.status as Status) : undefined;
  const tickets = all.filter((t) => (!status || t.status === status) && (!sp.project || t.project_id === sp.project));
  const q = (s?: string) => {
    const u = new URLSearchParams();
    if (s) u.set("status", s);
    if (sp.project) u.set("project", sp.project);
    return `/tickets${u.size ? "?" + u : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h1 className="h1">T&amp;M tickets</h1>
        <Link href="/tickets/new" className="btn-primary hidden md:inline-flex">+ New ticket</Link>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip href={q()} on={!status}>All ({all.length})</Chip>
        {STATUSES.map((s) => (
          <Chip key={s} href={q(s)} on={status === s}>{STAGE_LABEL[s]} ({all.filter((t) => t.status === s).length})</Chip>
        ))}
      </div>
      {projects.length > 1 && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="text-muted">Project:</span>
          <Link href={status ? `/tickets?status=${status}` : "/tickets"} className={!sp.project ? "font-semibold" : "text-muted"}>All</Link>
          {projects.map((p) => (
            <Link key={p.id} href={`/tickets?${new URLSearchParams({ ...(status ? { status } : {}), project: p.id })}`} className={sp.project === p.id ? "font-semibold" : "text-muted hover:text-ink"}>{p.name}</Link>
          ))}
        </div>
      )}

      <div className="card divide-y divide-line">
        {tickets.length === 0 && <p className="p-6 text-center text-sm text-muted">No tickets here yet.</p>}
        {tickets.map((t) => (
          <Link key={t.id} href={`/tickets/${t.id}`} className="flex items-center gap-3 p-4 hover:bg-paper/60">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{ticketNo(t.number)}</span>
                {t.co_number !== null && <span className="font-semibold text-ink">{coNo(t.co_number)}</span>}
                <StatusBadge status={t.status} />
                {t.needs_pricing && <span className="badge bg-warn-soft text-warn">Needs price</span>}
              </div>
              <p className="mt-1 truncate font-semibold">{t.title}</p>
              <p className="truncate text-xs text-muted">{t.project_name} · {shortDate(t.work_date)} · {t.created_by_name}</p>
            </div>
            {admin && <p className="shrink-0 font-semibold tabular-nums">{money(t.total)}</p>}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand text-white" : "border-line bg-white text-muted hover:text-ink"}`}>
      {children}
    </Link>
  );
}
