import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { loadProjectBilling } from "@/lib/payapps-store";
import { changeOrdersToFold } from "@/lib/payapp";
import { ActionForm } from "@/components/ActionForm";
import { ScheduleEditor } from "@/components/ScheduleEditor";
import { coNo, money, shortDate } from "@/lib/format";
import { saveContractAction, startPayApp } from "../../actions";
import { PayAppBadge } from "../../badge";
import { listContractsSafe } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";

export const metadata = { title: "Job billing" };

export default async function ProjectBillingPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see pay applications.</p>;
  const project = (await repo.listProjects()).find((p) => p.id === projectId);
  if (!project) notFound();
  const [b, tickets, contracts] = await Promise.all([loadProjectBilling(repo, projectId), repo.listTickets(), listContractsSafe(repo)]);
  const accepted = contracts.find((x) => x.project_id === projectId && x.status === "accepted");
  const proposal = contracts.find((x) => x.project_id === projectId);
  const c = b.contract;
  const last = b.computed[b.computed.length - 1];
  const draft = b.apps.find((a) => a.status === "draft");
  const toFold = changeOrdersToFold(tickets, b.sov, projectId);
  const pending = tickets.filter((t) => t.project_id === projectId && (t.status === "signed" || t.status === "submitted"));
  const allBilled = last && last.lines.length > 0 && last.lines.every((l) => l.balance <= 0.005);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/pay-apps" className="hover:text-ink">Pay applications</Link> /</p>
        <h1 className="h1">{project.name}</h1>
        <p className="text-sm text-muted">{[project.number && `Job ${project.number}`, project.gc_name].filter(Boolean).join(" · ")}</p>
      </div>

      {c && (
        <section className="card p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">Pay applications</h2>
            {!draft && (
              <ActionForm action={startPayApp} submitLabel={`Start pay application #${(last?.app.number ?? 0) + 1}`} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="project_id" value={projectId} />
              </ActionForm>
            )}
          </div>
          {!draft && toFold.length > 0 && (
            <p className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
              {toFold.length} approved change order{toFold.length === 1 ? "" : "s"} ({toFold.map((t) => coNo(t.co_number)).join(", ")}, {money(toFold.reduce((s, t) => s + t.total, 0))}) will be added to the next pay application and billed in full.
            </p>
          )}
          {pending.length > 0 && <p className="mb-3 text-xs text-muted">{pending.length} change order{pending.length === 1 ? " is" : "s are"} still waiting on the GC and will be added once approved.</p>}
          {b.computed.length === 0 ? <p className="text-sm text-muted">No pay applications yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead><tr className="text-left text-xs text-muted">
                  <th className="py-2 pr-2 font-medium">#</th><th className="px-2 py-2 font-medium">Period to</th><th className="px-2 py-2 text-right font-medium">Completed to date</th>
                  <th className="px-2 py-2 text-right font-medium">Retainage</th><th className="px-2 py-2 text-right font-medium">Payment due</th><th className="py-2 pl-2 font-medium">Status</th>
                </tr></thead>
                <tbody>
                  {[...b.computed].reverse().map((x) => (
                    <tr key={x.app.id} className="border-t border-line/70">
                      <td className="py-2 pr-2"><Link href={`/pay-apps/${x.app.id}`} className="font-semibold hover:text-brand">#{x.app.number}</Link></td>
                      <td className="px-2 py-2">{shortDate(x.app.period_to)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{money(x.completedToDate)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{money(x.retainage)}{x.app.retainage_pct === 0 && <span className="block text-xs text-brand-dark">released</span>}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{money(x.currentDue)}</td>
                      <td className="py-2 pl-2"><PayAppBadge status={x.app.status} />{x.app.status === "paid" && x.app.amount_paid !== null && Math.abs(x.app.amount_paid - x.currentDue) > 0.5 && <span className="block text-xs text-warn">Paid {money(x.app.amount_paid)}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!draft && last && last.retainage > 0 && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-2 text-sm text-muted">{allBilled ? "The job is fully billed. " : ""}When the job is complete, bill the {money(last.retainage)} of retainage held with a final application at 0% retainage.</p>
              <ActionForm action={startPayApp} submitLabel="Start final application (release retainage)" className="space-y-2">
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="final" value="1" />
              </ActionForm>
            </div>
          )}
        </section>
      )}

      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 font-bold">Contract</h2>
        <p className="mb-4 text-sm text-muted">From your subcontract with {project.gc_name || "the GC"}. Printed on each pay application.</p>
        {accepted ? (
          <p className="mb-4 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">
            Set up from <Link href={`/contracts/${accepted.id}`} className="font-semibold underline">contract {contractNo(accepted.number)}</Link>, accepted {shortDate(accepted.accepted_at)}. Change orders add to it as they&apos;re approved.
          </p>
        ) : !c && (
          <p className="mb-4 rounded-lg bg-paper px-3 py-2 text-sm">
            {proposal
              ? <>Proposal <Link href={`/contracts/${proposal.id}`} className="font-semibold text-brand underline">{contractNo(proposal.number)}</Link> fills this in, with its schedule of values, when the GC accepts it. Or enter the contract by hand below.</>
              : <>Bidding this job? <Link href={`/contracts/new?project=${projectId}`} className="font-semibold text-brand underline">Build the original contract</Link> and this fills in when the GC signs it. Or enter it by hand below.</>}
          </p>
        )}
        <ActionForm action={saveContractAction} submitLabel={c ? "Save contract" : "Set up billing"}>
          <input type="hidden" name="project_id" value={projectId} />
          <div className="grid gap-4 sm:grid-cols-3">
            <F name="contract_amount" label="Original contract amount" v={c ? String(c.contract_amount) : ""} required />
            <F name="retainage_pct" label="Retainage %" v={c ? String(c.retainage_pct) : "5"} />
            <F name="contract_date" label="Contract date" v={c?.contract_date ?? ""} type="date" />
            <F name="owner_name" label="Owner" v={c?.owner_name ?? ""} />
            <F name="architect" label="Architect" v={c?.architect ?? ""} />
            <F name="billing_contact" label="GC billing contact" v={c?.billing_contact ?? ""} />
            <div className="sm:col-span-3"><F name="owner_address" label="Owner address" v={c?.owner_address ?? ""} /></div>
          </div>
          <p className="text-xs text-muted">Nevada limits retention to 5% of each progress payment on most private jobs (NRS 624.609 and 624.624), unless the contract allows less. Check your subcontract.</p>
        </ActionForm>
      </section>

      {c && (
        <section className="card p-4 sm:p-5">
          <h2 className="mb-1 font-bold">Schedule of values</h2>
          <p className="mb-4 text-sm text-muted">Break the contract into the lines you bill against each month (G703 continuation sheet).</p>
          <ScheduleEditor projectId={projectId} lines={b.sov} contractAmount={c.contract_amount} />
        </section>
      )}
    </div>
  );
}

function F({ name, label, v, required, type }: { name: string; label: string; v: string; required?: boolean; type?: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} defaultValue={v} required={required} type={type} className="input" inputMode={type ? undefined : name.includes("amount") || name.includes("pct") ? "decimal" : undefined} />
    </div>
  );
}
