import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { contractSum, getContract } from "@/lib/contracts-store";
import { budgetFromEstimate, contractNo, estimateTotals } from "@/lib/contracts";
import { loadProjectBilling } from "@/lib/payapps-store";
import { ActionForm } from "@/components/ActionForm";
import { ContractEditor } from "@/components/ContractEditor";
import { ContractDocument } from "@/components/ContractDocument";
import { CopyLink } from "@/components/CopyLink";
import { coNo, money, num, shortDate } from "@/lib/format";
import { deleteContractAction, markAcceptedAction, reviseContractAction, sendContractAction, applyEstimateBudgetAction } from "../actions";
import { ContractBadge } from "../badge";

export const metadata = { title: "Contract" };

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see contracts.</p>;
  const c = await getContract(repo, id);
  if (!c) notFound();
  const [company, labor, material, equipment, tickets, billing, budgets] = await Promise.all([
    repo.getCompany(), repo.listCatalog("labor"), repo.listCatalog("material"), repo.listCatalog("equipment"), repo.listTickets(),
    loadProjectBilling(repo, c.project_id), repo.list<{ id: string; project_id: string; labor_hours: number; labor_cost: number; material_cost: number; equipment_cost: number; other_cost: number }>("project_budgets", { project_id: c.project_id }),
  ]);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "app.opioh.com";
  const link = c.share_token ? `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}/accept/${c.share_token}` : "";
  const totals = estimateTotals(c.estimate, c.markup_pct, c.material_tax_pct);
  const sum = contractSum(c, tickets);
  const cos = tickets.filter((t) => t.project_id === c.project_id && t.co_number !== null && t.status !== "draft");
  const fromEstimate = budgetFromEstimate(c.estimate, c.material_tax_pct);
  const budget = budgets[0];
  const budgetDiffers = c.estimate.length > 0 && (!budget || (["labor_hours", "labor_cost", "material_cost", "equipment_cost", "other_cost"] as const).some((k) => Math.abs((budget[k] ?? 0) - fromEstimate[k]) > 0.5));
  const linkedHere = billing.contract && (billing.contract as { contract_id?: string | null }).contract_id === c.id;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted"><Link href="/contracts" className="hover:text-ink">Contracts</Link> / {contractNo(c.number)}</p>
          <h1 className="h1">{c.title || c.project_name}</h1>
          <p className="text-sm text-muted"><ContractBadge status={c.status} /> {c.gc_name} · {money(c.contract_amount)}</p>
        </div>
        <a href={`/contracts/${c.id}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">{c.status === "draft" ? "Preview PDF" : "PDF"}</a>
      </div>

      {c.status === "draft" && (
        <>
          <section className="card space-y-3 p-4 sm:p-5">
            <h2 className="font-bold">Send to the GC</h2>
            <p className="text-sm text-muted">Save your changes first. Sending locks the proposal and makes a private link where the GC reviews and signs it. You can revise it later if they ask for changes.</p>
            <ActionForm action={sendContractAction} submitLabel="Send for signature" className="space-y-3">
              <input type="hidden" name="id" value={c.id} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="email" value="1" defaultChecked={Boolean(c.gc_contact_email)} className="h-5 w-5 accent-brand" />
                Email the link and PDF to {c.gc_contact_email || "the GC contact (add an email below)"}
              </label>
            </ActionForm>
            {link && <CopyLink url={link} />}
          </section>
          <ContractEditor
            contract={c}
            catalog={{
              labor: labor.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name, cost_rate: r.cost_rate, reg_rate: r.reg_rate })),
              material: material.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name, unit: r.unit, unit_cost: r.unit_cost })),
              equipment: equipment.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name, unit: r.unit, rate: r.rate })),
            }}
          />
          <PaperAcceptance id={c.id} name={c.gc_contact_name} />
          <form action={deleteContractAction} className="text-center">
            <input type="hidden" name="id" value={c.id} />
            <button className="text-sm text-bad underline hover:no-underline">Delete this draft</button>
          </form>
        </>
      )}

      {c.status === "sent" && (
        <section className="card space-y-3 p-4 sm:p-5">
          <h2 className="font-bold">Waiting on {c.gc_name || "the GC"} to sign</h2>
          <p className="text-sm text-muted">
            Sent {shortDate(c.sent_at)}{c.gc_contact_email ? ` to ${c.gc_contact_email}` : ""}. {c.viewed_at ? `They opened it ${shortDate(c.viewed_at)}.` : "Not opened yet."}
            {c.valid_until ? ` Good through ${shortDate(c.valid_until)}.` : ""}
          </p>
          {link && <CopyLink url={link} />}
          <div className="flex flex-wrap gap-2">
            {link && <a href={link} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open the signing page</a>}
            <form action={reviseContractAction}><input type="hidden" name="id" value={c.id} /><button className="btn-secondary btn-sm">Revise it</button></form>
          </div>
          {c.gc_contact_email && (
            <ActionForm action={sendContractAction} submitLabel={`Email it again to ${c.gc_contact_email}`} className="space-y-2">
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="email" value="1" />
            </ActionForm>
          )}
        </section>
      )}
      {c.status === "sent" && <PaperAcceptance id={c.id} name={c.gc_contact_name} />}

      {c.status === "declined" && (
        <section className="card space-y-2 border-bad/30 p-4 sm:p-5">
          <h2 className="font-bold">Declined {shortDate(c.declined_at)}</h2>
          {c.decline_reason && <p className="text-sm">&ldquo;{c.decline_reason}&rdquo;</p>}
          <form action={reviseContractAction}><input type="hidden" name="id" value={c.id} /><button className="btn-secondary btn-sm">Revise and send again</button></form>
        </section>
      )}

      {c.status === "accepted" && (
        <section className="card space-y-4 p-4 sm:p-5">
          <div>
            <h2 className="font-bold">Accepted {shortDate(c.accepted_at)} by {c.gc_signer_name}{c.gc_signer_title ? `, ${c.gc_signer_title}` : ""}</h2>
            <p className="text-sm text-muted">This is the job&apos;s original contract. Changes to the work go through change orders, which add to the contract sum below.</p>
          </div>
          <dl className="grid gap-2 sm:grid-cols-4">
            <Stat k="Original contract" v={money(sum.original)} />
            <Stat k={`Approved change orders (${cos.filter((t) => t.status === "approved" || t.status === "billed").length})`} v={money(sum.approved)} />
            <Stat k="Contract sum to date" v={money(sum.revised)} strong />
            <Stat k="Pending with the GC" v={money(sum.pending)} />
          </dl>
          {cos.length > 0 && (
            <div className="rounded-lg bg-paper p-3 text-sm">
              {cos.map((t) => (
                <p key={t.id} className="flex justify-between gap-2"><Link href={`/tickets/${t.id}`} className="hover:text-brand">{coNo(t.co_number)} {t.title}</Link><span className="shrink-0 tabular-nums text-muted">{money(t.total)} · {t.status}</span></p>
              ))}
            </div>
          )}
          <div className="border-t border-line pt-4">
            <h3 className="mb-2 font-semibold">What this contract set up</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href={`/pay-apps/project/${c.project_id}`} className="font-semibold text-brand hover:underline">Pay applications</Link>:{" "}
                {linkedHere ? `contract sum ${money(billing.contract!.contract_amount)}, ${billing.contract!.retainage_pct}% retainage, ${billing.sov.filter((s) => !s.ticket_id).length} schedule of values lines.` : "billing setup on this job was changed by hand since."}
                {billing.apps.length > 0 && c.applied_at && billing.sov.filter((s) => !s.ticket_id).length !== c.sov.length && " The schedule of values already on the job was kept because pay applications had been made."}
              </li>
              <li>
                <Link href={`/job-cost/${c.project_id}`} className="font-semibold text-brand hover:underline">Job cost</Link>:{" "}
                {c.estimate.length === 0 ? "no estimate on this contract, so the budget is set by hand." : budgetDiffers ? "the job budget differs from this estimate." : `budget from the estimate: ${num(fromEstimate.labor_hours)} labor hours, ${money(totals.cost)} cost.`}
              </li>
              <li><Link href={`/lien-waivers/project/${c.project_id}`} className="font-semibold text-brand hover:underline">Lien deadlines and waivers</Link>: owner {c.owner_name || "(not filled in)"}.</li>
            </ul>
            {budgetDiffers && (
              <form action={applyEstimateBudgetAction} className="mt-3">
                <input type="hidden" name="id" value={c.id} />
                <button className="btn-secondary btn-sm">Use this estimate as the job budget</button>
              </form>
            )}
          </div>
        </section>
      )}

      {c.status !== "draft" && c.estimate.length > 0 && (
        <section className="card p-4 sm:p-5">
          <h2 className="font-bold">Your estimate <span className="text-sm font-normal text-muted">(not shown to the GC)</span></h2>
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-4">
            <Stat k={`Labor (${num(totals.laborHours)} hrs)`} v={money(totals.labor)} />
            <Stat k="Materials incl. tax" v={money(totals.material + totals.materialTax)} />
            <Stat k="Equipment, subs, other" v={money(totals.equipment + totals.other)} />
            <Stat k="Margin on price" v={c.contract_amount > 0 ? `${Math.round(((c.contract_amount - totals.cost) / c.contract_amount) * 1000) / 10}%` : "-"} strong />
          </dl>
        </section>
      )}

      {c.status !== "draft" && <ContractDocument c={c} company={company} />}
    </div>
  );
}

function Stat({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`rounded-lg p-3 ${strong ? "bg-brand-soft" : "bg-paper"}`}>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className={`text-lg font-bold tabular-nums ${strong ? "text-brand-dark" : ""}`}>{v}</dd>
    </div>
  );
}

function PaperAcceptance({ id, name }: { id: string; name: string }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  return (
    <details className="card">
      <summary className="cursor-pointer p-4 text-sm font-semibold">Signed on paper or on the GC&apos;s own subcontract form?</summary>
      <div className="border-t border-line p-4">
        <p className="mb-3 text-sm text-muted">Record it here and the job is set up the same way: contract sum and schedule of values for pay apps, the estimate as the budget, and the owner for lien notices.</p>
        <ActionForm action={markAcceptedAction} submitLabel="Mark accepted" className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="acc_name">Signed by (GC)</label><input id="acc_name" name="name" className="input" defaultValue={name} required /></div>
            <div><label className="label" htmlFor="acc_title">Title</label><input id="acc_title" name="title" className="input" /></div>
            <div><label className="label" htmlFor="acc_date">Date signed</label><input id="acc_date" name="date" type="date" className="input" defaultValue={today} /></div>
          </div>
        </ActionForm>
      </div>
    </details>
  );
}
