import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { getPayApp } from "@/lib/payapps-store";
import { ActionForm } from "@/components/ActionForm";
import { PayAppEditor } from "@/components/PayAppEditor";
import { money, shortDate } from "@/lib/format";
import { deletePayAppAction, markPaidAction, reopenPayApp, submitPayAppAction } from "../actions";
import { PayAppBadge } from "../badge";

export const metadata = { title: "Pay application" };

export default async function PayAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see pay applications.</p>;
  const p = await getPayApp(repo, id);
  if (!p) notFound();
  const project = (await repo.listProjects()).find((x) => x.id === p.app.project_id)!;
  const x = p.computed;
  const draft = p.app.status === "draft";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const coBilled = x.lines.filter((l) => l.sov.ticket_id && l.thisPeriod > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted"><Link href="/pay-apps" className="hover:text-ink">Pay applications</Link> / <Link href={`/pay-apps/project/${project.id}`} className="hover:text-ink">{project.name}</Link> /</p>
          <h1 className="h1">Pay application #{p.app.number} <PayAppBadge status={p.app.status} /></h1>
          <p className="text-sm text-muted">Period to {shortDate(p.app.period_to)} · {project.gc_name}{p.app.retainage_pct === 0 && " · final, retainage released"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.app.status !== "draft" && <Link href={`/lien-waivers?pay_app=${id}`} className="btn-secondary">Lien waivers</Link>}
          <a href={`/pay-apps/${id}/pdf`} target="_blank" className="btn-secondary">PDF (G702 / G703)</a>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card p-4 sm:p-5 lg:col-span-2">
          <h2 className="mb-3 font-bold">Application summary</h2>
          <dl className="space-y-1 text-sm">
            <Row n="1" k="Original contract sum" v={x.originalContract} />
            <Row n="2" k="Net change by change orders" v={x.changeOrders} />
            <Row n="3" k="Contract sum to date" v={x.contractToDate} strong />
            <Row n="4" k="Total completed and stored to date" v={x.completedToDate} />
            <Row n="5" k={`Retainage (${p.app.retainage_pct}%)`} v={x.retainage} />
            <Row n="6" k="Total earned less retainage" v={x.earnedLessRetainage} />
            <Row n="7" k="Less previous certificates for payment" v={x.previousCertificates} />
            <Row n="8" k="Current payment due" v={x.currentDue} big />
            <Row n="9" k="Balance to finish, including retainage" v={x.balanceToFinish} />
          </dl>
          {coBilled.length > 0 && (
            <p className="mt-4 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
              Includes {coBilled.length} change order{coBilled.length === 1 ? "" : "s"}: {coBilled.map((l) => l.sov.item_no).join(", ")}. {draft ? "They move to Billed when you submit." : ""}
            </p>
          )}
        </section>

        <section className="card space-y-3 p-4 sm:p-5">
          <h2 className="font-bold">Next step</h2>
          {draft && (
            <>
              <p className="text-sm text-muted">Fill in this period below and save. When it&apos;s right, download the PDF, sign it and send it to the GC, then mark it submitted.</p>
              <form action={submitPayAppAction}><input type="hidden" name="id" value={id} /><button className="btn-primary w-full">Mark as submitted to GC</button></form>
              {p.isLatest && <form action={deletePayAppAction}><input type="hidden" name="id" value={id} /><button className="text-sm text-bad hover:underline">Delete this draft</button></form>}
            </>
          )}
          {p.app.status === "submitted" && (
            <>
              <p className="text-sm text-muted">Submitted {shortDate(p.app.submitted_at)}. Record the payment when the check arrives.</p>
              <ActionForm action={markPaidAction} submitLabel="Record payment" className="space-y-2">
                <input type="hidden" name="id" value={id} />
                <label className="block"><span className="label">Amount received</span><input name="amount_paid" defaultValue={x.currentDue.toFixed(2)} className="input tabular-nums" inputMode="decimal" /></label>
                <label className="block"><span className="label">Date received</span><input name="paid_at" type="date" defaultValue={today} className="input" /></label>
              </ActionForm>
            </>
          )}
          {p.app.status === "paid" && <p className="text-sm">Paid <b>{money(p.app.amount_paid ?? 0)}</b> on {shortDate(p.app.paid_at)}.{p.app.amount_paid !== null && Math.abs(p.app.amount_paid - x.currentDue) > 0.5 && <span className="block text-warn">That&apos;s {money(Math.abs(x.currentDue - p.app.amount_paid))} {p.app.amount_paid < x.currentDue ? "short of" : "more than"} the amount due.</span>}</p>}
          <Link href={`/lien-waivers?pay_app=${id}`} className="block text-sm text-brand hover:underline">Lien waivers for this application</Link>
          {!draft && p.isLatest && (
            <form action={reopenPayApp}><input type="hidden" name="id" value={id} /><button className="text-sm text-muted underline hover:text-ink">Move back to draft to make changes</button></form>
          )}
        </section>
      </div>

      {draft ? <PayAppEditor app={p.app} lines={x.lines} /> : (
        <section className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium">Item</th><th className="px-2 py-2 text-right font-medium">Scheduled</th><th className="px-2 py-2 text-right font-medium">Previous</th>
              <th className="px-2 py-2 text-right font-medium">This period</th><th className="px-2 py-2 text-right font-medium">Stored</th><th className="px-2 py-2 text-right font-medium">To date</th>
              <th className="px-2 py-2 text-right font-medium">%</th><th className="px-4 py-2 text-right font-medium">Retainage</th>
            </tr></thead>
            <tbody>
              {x.lines.map((l) => (
                <tr key={l.sov.id} className="border-t border-line/70">
                  <td className="px-4 py-1.5"><span className="text-muted">{l.sov.item_no}</span> {l.sov.description}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.scheduled)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.previous)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.thisPeriod)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.stored)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.completed)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{Math.round(l.pct * 100)}%</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{money(l.retainage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Row({ n, k, v, strong, big }: { n: string; k: string; v: number; strong?: boolean; big?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${big ? "border-t border-line pt-2 text-base font-bold" : strong ? "font-semibold" : ""}`}>
      <dt><span className="mr-2 inline-block w-4 text-muted">{n}.</span>{k}</dt>
      <dd className="tabular-nums">{money(v)}</dd>
    </div>
  );
}
