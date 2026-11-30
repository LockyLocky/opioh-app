import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { loadJobCost } from "@/lib/jobcost-store";
import { CATEGORIES, CATEGORY_LABEL, STATUS_LABEL } from "@/lib/jobcost";
import { ActionForm } from "@/components/ActionForm";
import { money, num, shortDate } from "@/lib/format";
import { addCostEntry, deleteCostEntry, saveBudget } from "../actions";
import { listContractsSafe } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";

export const metadata = { title: "Job cost" };

const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);

export default async function ProjectJobCostPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see job cost.</p>;
  const project = (await repo.listProjects()).find((p) => p.id === projectId);
  if (!project) notFound();
  const [jc, contracts] = await Promise.all([loadJobCost(repo, projectId), listContractsSafe(repo)]);
  const estimated = contracts.find((c) => c.project_id === projectId && c.status === "accepted" && c.estimate.length > 0);
  const b = jc.budget;
  const [label, style] = STATUS_LABEL[jc.status];
  const maxWeek = Math.max(1, ...jc.weekly.map((w) => w.hours));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted"><Link href="/job-cost" className="hover:text-ink">Job cost</Link> /</p>
          <h1 className="h1">{project.name} <span className={`badge align-middle ${style}`}>{label}</span></h1>
          <p className="text-sm text-muted">{[project.number && `Job ${project.number}`, project.gc_name].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Cost to date" value={money(jc.total.actual)} sub={jc.total.revised ? `${pct(jc.total.used)} of ${money(jc.total.revised)} budget` : "No budget yet"} />
        <Kpi label="Job complete" value={pct(jc.pctComplete)} sub={jc.pctComplete === null ? "Start a pay application to track" : "from the latest pay application"} />
        <Kpi label="Projected final cost" value={jc.projectedCost === null ? "-" : money(jc.projectedCost)} sub={jc.projectedOverrun === null ? "needs % complete" : jc.projectedOverrun > 0 ? `${money(jc.projectedOverrun)} over budget` : `${money(-jc.projectedOverrun)} under budget`} warn={(jc.projectedOverrun ?? 0) > 0} />
        <Kpi label="Labor hours" value={num(jc.hours.actual)} sub={jc.hours.revised ? `${pct(jc.hours.used)} of ${num(jc.hours.revised)} budgeted` : "from daily reports"} />
      </div>

      {jc.missingCostRates.length > 0 && (
        <p className="rounded-lg bg-warn-soft px-4 py-3 text-sm text-warn">
          No cost rate for {jc.missingCostRates.join(", ")}, so those hours count as $0. Add &quot;Your cost $/hr&quot; in <Link href="/settings/rates" className="font-semibold underline">Price book</Link>.
        </p>
      )}

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead><tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium"></th><th className="px-2 py-2 text-right font-medium">Original budget</th><th className="px-2 py-2 text-right font-medium">Change orders</th>
            <th className="px-2 py-2 text-right font-medium">Revised budget</th><th className="px-2 py-2 text-right font-medium">Cost to date</th>
            <th className="px-2 py-2 text-right font-medium">Remaining</th><th className="px-4 py-2 font-medium">Used</th>
          </tr></thead>
          <tbody>
            {[...jc.lines, { ...jc.total, category: "total" as const }].map((l) => (
              <tr key={l.category} className={`border-t border-line/70 ${l.category === "total" ? "font-bold" : ""}`}>
                <td className="px-4 py-2">{l.category === "total" ? "Total" : CATEGORY_LABEL[l.category]}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(l.budget)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(l.changeOrders)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(l.revised)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(l.actual)}</td>
                <td className={`px-2 py-2 text-right tabular-nums ${l.remaining < 0 ? "text-bad" : ""}`}>{money(l.remaining)}</td>
                <td className="px-4 py-2"><Bar used={l.used} mark={jc.pctComplete} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Change orders add their cost (at your cost rates, no markup) from {jc.coCount} approved change order{jc.coCount === 1 ? "" : "s"}. The tick on each bar is how complete the job is.
        </p>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-4 sm:p-5">
          <h2 className="mb-3 font-bold">Labor hours by week</h2>
          {jc.weekly.length === 0 ? <p className="text-sm text-muted">No daily reports yet. Hours come from foremen&apos;s daily reports.</p> : (
            <div className="space-y-1.5">
              {jc.weekly.map((w) => (
                <div key={w.week} className="flex items-center gap-2 text-xs">
                  <span className="w-20 shrink-0 text-muted">Wk of {shortDate(w.week).replace(/, \d{4}$/, "")}</span>
                  <span className="h-4 rounded bg-brand/70" style={{ width: `${(w.hours / maxWeek) * 70}%` }} />
                  <span className="tabular-nums">{num(w.hours)}</span>
                </div>
              ))}
            </div>
          )}
          {jc.byClass.length > 0 && (
            <div className="mt-4 border-t border-line pt-3 text-sm">
              {jc.byClass.map((c) => <p key={c.classification} className="flex justify-between text-muted"><span>{c.classification}</span><span className="tabular-nums">{num(c.hours)} hrs</span></p>)}
            </div>
          )}
        </section>

        <section className="card p-4 sm:p-5">
          <h2 className="mb-1 font-bold">Budget</h2>
          <p className="mb-3 text-sm text-muted">From your estimate for this job, at cost (before overhead and profit).</p>
          {estimated && <p className="mb-3 text-sm">The estimate on <Link href={`/contracts/${estimated.id}`} className="font-semibold text-brand underline">contract {contractNo(estimated.number)}</Link> {b ? "is where this budget comes from. You can adjust it here." : "can fill this in from the contract page."}</p>}
          <ActionForm action={saveBudget} submitLabel="Save budget">
            <input type="hidden" name="project_id" value={projectId} />
            <div className="grid grid-cols-2 gap-3">
              <F name="labor_hours" label="Labor hours" v={b?.labor_hours} />
              <F name="labor_cost" label="Labor $" v={b?.labor_cost} />
              <F name="material_cost" label="Materials $" v={b?.material_cost} />
              <F name="equipment_cost" label="Equipment $" v={b?.equipment_cost} />
              <F name="other_cost" label="Subs and other $" v={b?.other_cost} />
            </div>
          </ActionForm>
        </section>
      </div>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 font-bold">Costs</h2>
        <p className="mb-3 text-sm text-muted">Supplier invoices, rentals, subs and anything else charged to this job. Labor comes in automatically from daily reports.</p>
        <ActionForm action={addCostEntry} submitLabel="Add cost" resetOnOk className="mb-4 grid gap-3 sm:grid-cols-6 sm:items-end">
          <input type="hidden" name="project_id" value={projectId} />
          <label className="block"><span className="label">Date</span><input name="entry_date" type="date" defaultValue={today} className="input" /></label>
          <label className="block"><span className="label">Category</span>
            <select name="category" className="input" defaultValue="material">{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select>
          </label>
          <label className="block sm:col-span-2"><span className="label">Description</span><input name="description" className="input" placeholder="Invoice 48812: wire and fittings" /></label>
          <label className="block"><span className="label">Vendor</span><input name="vendor" className="input" /></label>
          <label className="block"><span className="label">Amount</span><input name="amount" className="input tabular-nums" inputMode="decimal" required /></label>
        </ActionForm>
        {jc.entries.length === 0 ? <p className="text-sm text-muted">No costs logged yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <tbody>
                {jc.entries.map((e) => (
                  <tr key={e.id} className="border-t border-line/70">
                    <td className="whitespace-nowrap py-1.5 pr-2 text-muted">{shortDate(e.entry_date)}</td>
                    <td className="px-2 py-1.5">{CATEGORY_LABEL[e.category]}</td>
                    <td className="px-2 py-1.5">{e.description}{e.vendor && <span className="text-muted"> · {e.vendor}</span>}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{money(e.amount)}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <form action={deleteCostEntry}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="project_id" value={projectId} /><button className="text-xs text-bad">Remove</button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Kpi({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className={`card p-4 ${warn ? "border-bad/30 bg-bad-soft" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Bar({ used, mark }: { used: number; mark: number | null }) {
  const over = mark !== null ? used > mark + 0.05 : used > 1;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2.5 w-28 rounded-full bg-paper">
        <div className={`h-2.5 rounded-full ${used > 1 ? "bg-bad" : over ? "bg-warn" : "bg-brand"}`} style={{ width: `${Math.min(100, used * 100)}%` }} />
        {mark !== null && <div className="absolute -top-1 h-[18px] w-0.5 bg-ink" style={{ left: `${Math.min(100, mark * 100)}%` }} />}
      </div>
      <span className="text-xs tabular-nums text-muted">{Math.round(used * 100)}%</span>
    </div>
  );
}

function F({ name, label, v }: { name: string; label: string; v?: number }) {
  return (
    <label className="block"><span className="label">{label}</span><input name={name} defaultValue={v ? String(v) : ""} className="input tabular-nums" inputMode="decimal" /></label>
  );
}
