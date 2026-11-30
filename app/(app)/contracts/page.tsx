import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { listContracts } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";
import { money, shortDate } from "@/lib/format";
import { ContractBadge } from "./badge";

export const metadata = { title: "Contracts" };

export default async function ContractsPage() {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see contracts.</p>;
  let contracts: Awaited<ReturnType<typeof listContracts>>;
  try {
    contracts = await listContracts(repo);
  } catch (e) {
    console.error("contracts:", e instanceof Error ? e.message : e);
    return (
      <div className="mx-auto max-w-2xl card p-5">
        <h1 className="h1">Contracts</h1>
        <p className="mt-2 text-sm">Contracts need one database update. In Supabase, open SQL Editor, paste in <code>supabase/migrations/0005_contracts.sql</code> and run it, then reload this page.</p>
      </div>
    );
  }
  const projects = await repo.listProjects();
  const out = contracts.filter((c) => c.status === "sent");
  const won = contracts.filter((c) => c.status === "accepted");
  const decided = contracts.filter((c) => c.status === "accepted" || c.status === "declined").length;
  const without = projects.filter((p) => p.active && !contracts.some((c) => c.project_id === p.id));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Contracts</h1>
          <p className="text-sm text-muted">Build the original contract for a job: scope, price from your estimate, schedule of values and terms. The GC signs online, and the job is set up for pay apps and job cost.</p>
        </div>
        <Link href="/contracts/new" className="btn-primary">+ New contract</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi label="Waiting on the GC" value={money(out.reduce((s, c) => s + c.contract_amount, 0))} sub={`${out.length} proposal${out.length === 1 ? "" : "s"} out for signature`} strong />
        <Kpi label="Accepted" value={money(won.reduce((s, c) => s + c.contract_amount, 0))} sub={`${won.length} contract${won.length === 1 ? "" : "s"}`} />
        <Kpi label="Win rate" value={decided ? `${Math.round((won.length / decided) * 100)}%` : "-"} sub="accepted of accepted + declined" />
      </div>

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium">No.</th><th className="px-2 py-2 font-medium">Job</th><th className="px-2 py-2 font-medium">GC</th>
            <th className="px-2 py-2 text-right font-medium">Price</th><th className="px-2 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Date</th>
          </tr></thead>
          <tbody>
            {contracts.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">No contracts yet. Start one for a job you&apos;re bidding.</td></tr>}
            {contracts.map((c) => (
              <tr key={c.id} className="border-t border-line/70">
                <td className="px-4 py-2"><Link href={`/contracts/${c.id}`} className="font-semibold hover:text-brand">{contractNo(c.number)}</Link></td>
                <td className="px-2 py-2"><Link href={`/contracts/${c.id}`} className="hover:text-brand">{c.title || c.project_name}</Link>{c.title !== c.project_name && <p className="text-xs text-muted">{c.project_name}</p>}</td>
                <td className="px-2 py-2">{c.gc_name}</td>
                <td className="px-2 py-2 text-right tabular-nums">{money(c.contract_amount)}</td>
                <td className="px-2 py-2"><ContractBadge status={c.status} />{c.status === "sent" && c.viewed_at && <span className="block text-xs text-muted">Opened by GC</span>}</td>
                <td className="px-4 py-2 text-muted">{shortDate(c.accepted_at ?? c.declined_at ?? c.sent_at ?? c.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {without.length > 0 && (
        <section className="card p-4 sm:p-5">
          <h2 className="mb-2 font-bold">Jobs without a contract</h2>
          <div className="flex flex-wrap gap-2">
            {without.map((p) => <Link key={p.id} href={`/contracts/new?project=${p.id}`} className="btn-secondary btn-sm">{p.name}</Link>)}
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
