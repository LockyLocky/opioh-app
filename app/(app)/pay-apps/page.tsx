import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { loadAllBilling } from "@/lib/payapps-store";
import { money, shortDate } from "@/lib/format";
import { PayAppBadge } from "./badge";

export const metadata = { title: "Pay applications" };

export default async function PayAppsPage() {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see pay applications.</p>;
  const [billing, projects] = await Promise.all([loadAllBilling(repo), repo.listProjects()]);
  const rows = billing.map((b) => {
    const last = b.computed[b.computed.length - 1];
    const project = projects.find((p) => p.id === b.contract.project_id);
    const unpaid = b.computed.filter((c) => c.app.status === "submitted").reduce((s, c) => s + c.currentDue, 0);
    return { b, last, project, unpaid };
  }).filter((r) => r.project);
  const held = rows.reduce((s, r) => s + (r.last?.retainage ?? 0), 0);
  const unpaid = rows.reduce((s, r) => s + r.unpaid, 0);
  const without = projects.filter((p) => p.active && !billing.some((b) => b.contract.project_id === p.id));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/billing" className="hover:text-ink">Billing</Link> /</p>
        <h1 className="h1">Pay applications</h1>
        <p className="text-sm text-muted">Monthly progress billing in the G702 / G703 layout, with approved change orders added for you and retainage tracked.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi label="Retainage held" value={money(held)} sub="across all jobs" strong />
        <Kpi label="Billed, not paid" value={money(unpaid)} sub="submitted pay applications" />
        <Kpi label="Jobs set up" value={String(rows.length)} sub={`${without.length} active job${without.length === 1 ? "" : "s"} not set up`} />
      </div>

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium">Job</th><th className="px-2 py-2 text-right font-medium">Contract to date</th>
            <th className="px-2 py-2 text-right font-medium">Billed to date</th><th className="px-2 py-2 text-right font-medium">Retainage held</th>
            <th className="px-4 py-2 font-medium">Latest</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted">No jobs set up for pay applications yet.</td></tr>}
            {rows.map(({ b, last, project }) => (
              <tr key={b.contract.id} className="border-t border-line/70">
                <td className="px-4 py-2"><Link href={`/pay-apps/project/${project!.id}`} className="font-semibold hover:text-brand">{project!.name}</Link><p className="text-xs text-muted">{project!.gc_name}</p></td>
                <td className="px-2 py-2 text-right tabular-nums">{money(last?.contractToDate ?? b.contract.contract_amount)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(last?.completedToDate ?? 0)}{last && last.contractToDate > 0 && <span className="block text-xs text-muted">{Math.round((last.completedToDate / last.contractToDate) * 100)}% complete</span>}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(last?.retainage ?? 0)}</td>
                <td className="px-4 py-2">{last ? <Link href={`/pay-apps/${last.app.id}`} className="hover:text-brand">#{last.app.number} · {shortDate(last.app.period_to)} <PayAppBadge status={last.app.status} /></Link> : <span className="text-muted">None yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {without.length > 0 && (
        <section className="card p-4 sm:p-5">
          <h2 className="mb-2 font-bold">Set up billing for a job</h2>
          <div className="flex flex-wrap gap-2">
            {without.map((p) => <Link key={p.id} href={`/pay-apps/project/${p.id}`} className="btn-secondary btn-sm">{p.name}</Link>)}
          </div>
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className={`card p-4 ${strong ? "border-brand/40 bg-brand-soft" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}
