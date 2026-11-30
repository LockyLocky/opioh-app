import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { loadAllJobCost } from "@/lib/jobcost-store";
import { STATUS_LABEL } from "@/lib/jobcost";
import { money, num } from "@/lib/format";

export const metadata = { title: "Job cost" };

const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);

export default async function JobCostPage() {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see job cost.</p>;
  const projects = (await repo.listProjects()).filter((p) => p.active);
  const all = await loadAllJobCost(repo, projects.map((p) => p.id));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/billing" className="hover:text-ink">Billing</Link> /</p>
        <h1 className="h1">Job cost vs. budget</h1>
        <p className="text-sm text-muted">Labor from daily reports and costs you log, compared with each job&apos;s estimate, so overruns show up while there&apos;s time to act.</p>
      </div>
      <section className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium">Job</th><th className="px-2 py-2 text-right font-medium">Budget</th><th className="px-2 py-2 text-right font-medium">Cost to date</th>
            <th className="px-2 py-2 text-right font-medium">Budget used</th><th className="px-2 py-2 text-right font-medium">Job complete</th>
            <th className="px-2 py-2 text-right font-medium">Labor hours</th><th className="px-4 py-2 font-medium">Status</th>
          </tr></thead>
          <tbody>
            {all.map(({ projectId, jc }) => {
              const p = projects.find((x) => x.id === projectId)!;
              const [label, style] = STATUS_LABEL[jc.status];
              return (
                <tr key={projectId} className="border-t border-line/70">
                  <td className="px-4 py-2"><Link href={`/job-cost/${projectId}`} className="font-semibold hover:text-brand">{p.name}</Link><p className="text-xs text-muted">{p.gc_name}</p></td>
                  <td className="px-2 py-2 text-right tabular-nums">{jc.total.revised ? money(jc.total.revised) : "-"}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(jc.total.actual)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{jc.total.revised ? pct(jc.total.used) : "-"}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{pct(jc.pctComplete)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{num(jc.hours.actual)}{jc.hours.revised > 0 && <span className="text-muted"> / {num(jc.hours.revised)}</span>}</td>
                  <td className="px-4 py-2"><span className={`badge ${style}`}>{label}</span>{jc.projectedOverrun !== null && jc.projectedOverrun > 0 && jc.status !== "no-budget" && <span className="block text-xs text-bad">~{money(jc.projectedOverrun)} over at this pace</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-muted">
        &quot;Job complete&quot; comes from the latest pay application. &quot;Budget used&quot; ahead of &quot;Job complete&quot; means costs are running ahead of progress.
      </p>
    </div>
  );
}
