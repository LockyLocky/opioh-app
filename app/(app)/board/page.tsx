import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { coNo, daysSince, money, moneyShort, nowMs, ticketNo } from "@/lib/format";
import { STAGE_HELP, STAGE_LABEL, STALE_DAYS, stageEnteredAt } from "@/lib/stages";
import type { Status, TicketSummary } from "@/lib/types";
import { loadOnboarding } from "@/lib/onboarding-store";
import { OnboardingCard } from "@/components/Onboarding";

export const metadata = { title: "Board" };

const COLUMNS: Status[] = ["signed", "submitted", "approved", "billed"];
const TOP: Record<Status, string> = {
  draft: "border-t-gray-300", signed: "border-t-sky-500", submitted: "border-t-amber-500", approved: "border-t-violet-500", billed: "border-t-brand",
};

export default async function BoardPage() {
  const { repo, session } = await getContext();
  const admin = isAdmin(session); // foremen never see dollar amounts
  const tickets = await repo.listTickets();
  // Getting started progress, for owners and admins of a subscribed company until they hide it.
  const steps = admin && session.access === "full" && !session.billing.onboarding.dismissed ? await loadOnboarding(session, repo) : null;
  const now = nowMs();
  const by = (s: Status) =>
    tickets.filter((t) => t.status === s).sort((a, b) => daysSince(stageEnteredAt(b), now) - daysSince(stageEnteredAt(a), now));
  const sum = (ts: TicketSummary[]) => ts.reduce((s, t) => s + t.total, 0);
  const avgDays = (ts: TicketSummary[]) => (ts.length ? Math.round(ts.reduce((s, t) => s + daysSince(stageEnteredAt(t), now), 0) / ts.length) : 0);

  const drafts = by("draft");
  const unbilled = tickets.filter((t) => ["signed", "submitted", "approved"].includes(t.status));
  const billed30 = by("billed").filter((t) => daysSince(t.billed_at, now) <= 30);
  // Days from GC signature to billing, for tickets billed in the last 90 days.
  const cycle = by("billed").filter((t) => t.signed_at && daysSince(t.billed_at, now) <= 90);
  const avgCycle = cycle.length
    ? Math.round(cycle.reduce((s, t) => s + (new Date(t.billed_at!).getTime() - new Date(t.signed_at!).getTime()) / 86_400_000, 0) / cycle.length)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Change order board</h1>
          <p className="text-sm text-muted">Where every signed ticket is, and how long it has been sitting there.</p>
        </div>
        <Link href="/tickets/new" className="btn-primary hidden md:inline-flex">+ New T&amp;M ticket</Link>
      </div>

      {steps && <OnboardingCard steps={steps} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Signed, not billed yet" value={admin ? money(sum(unbilled)) : count(unbilled.length, "ticket")} sub={admin ? count(unbilled.length, "ticket") : "signed by the GC"} strong />
        <Kpi label="Waiting on GC approval" value={admin ? money(sum(by("submitted"))) : count(by("submitted").length, "ticket")} sub={`avg ${avgDays(by("submitted"))} days waiting`} />
        <Kpi label="Billed, last 30 days" value={admin ? money(sum(billed30)) : count(billed30.length, "change order")} sub={admin ? count(billed30.length, "change order") : "done and billed"} />
        <Kpi label="Signature to billing" value={avgCycle === null ? "n/a" : `${avgCycle} days`} sub="average, last 90 days" />
      </div>

      {drafts.length > 0 && (
        <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
          <span className="font-semibold">Not signed yet ({drafts.length})</span>
          {drafts.map((t) => (
            <Link key={t.id} href={`/tickets/${t.id}`} className="text-muted hover:text-ink">
              {ticketNo(t.number)} {t.title} <span className="text-xs">({t.project_name})</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((s) => {
          const list = s === "billed" ? billed30 : by(s);
          return (
            <section key={s} className={`card border-t-4 ${TOP[s]} flex flex-col`}>
              <div className="border-b border-line px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-bold">{STAGE_LABEL[s]}{s === "billed" && <span className="font-normal text-muted"> (30 days)</span>}</h2>
                  {admin && <span className="text-lg font-bold tabular-nums">{money(sum(list))}</span>}
                </div>
                <p className="text-xs text-muted">
                  {list.length} {list.length === 1 ? "ticket" : "tickets"}
                  {s !== "billed" && list.length > 0 && <> · avg {avgDays(list)} days here</>}
                </p>
                <p className="mt-1 text-xs text-muted">{STAGE_HELP[s]}</p>
              </div>
              <div className="flex flex-col gap-2 p-3">
                {list.length === 0 && <p className="px-1 py-4 text-center text-sm text-muted">Nothing here</p>}
                {list.map((t) => <BoardCard key={t.id} t={t} now={now} admin={admin} />)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className={`card p-4 ${strong ? "border-brand/40 bg-brand-soft" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function BoardCard({ t, now, admin }: { t: TicketSummary; now: number; admin: boolean }) {
  const days = daysSince(stageEnteredAt(t), now);
  const limit = STALE_DAYS[t.status];
  const stale = limit !== undefined && days >= limit;
  return (
    <Link href={`/tickets/${t.id}`} className="block rounded-lg border border-line bg-white p-3 hover:border-brand/50 hover:shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold leading-snug">{t.title}</p>
        {admin && <p className="shrink-0 text-sm font-bold tabular-nums">{moneyShort(t.total)}</p>}
      </div>
      <p className="mt-1 truncate text-xs text-muted">{t.project_name} · {t.gc_name}</p>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-muted">{coNo(t.co_number) || ticketNo(t.number)}</span>
        <span className="flex items-center gap-2">
          {admin && t.needs_pricing && <span className="badge bg-warn-soft text-warn">Needs price</span>}
          <span className={stale ? "badge bg-bad-soft text-bad" : "text-muted"}>{days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"}`}</span>
        </span>
      </div>
    </Link>
  );
}
