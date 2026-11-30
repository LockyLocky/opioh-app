import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import type { LienWaiver } from "@/lib/lien-store";
import { WAIVER_FORMS, WAIVER_TYPES, BOUNCED_CHECK_RULE } from "@/lib/lien-forms";
import type { PayApp } from "@/lib/payapp";
import { ActionForm } from "@/components/ActionForm";
import { money, shortDate } from "@/lib/format";
import { deleteWaiverAction, saveWaiverAction, setWaiverStatusAction } from "../actions";
import { NotLegalAdvice, WaiverBadge } from "../ui";

export const metadata = { title: "Lien waiver" };

export default async function WaiverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see lien waivers.</p>;
  const w = await repo.get<LienWaiver>("lien_waivers", id);
  if (!w) notFound();
  const project = (await repo.listProjects()).find((p) => p.id === w.project_id);
  const app = w.pay_app_id ? await repo.get<PayApp>("pay_apps", w.pay_app_id) : null;
  const form = WAIVER_FORMS[w.waiver_type];
  const given = w.direction === "given";
  const locked = given && w.status !== "draft";
  const paidAndCleared = app?.status === "paid";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">
            <Link href="/lien-waivers" className="hover:text-ink">Lien waivers</Link> / <Link href={`/lien-waivers/project/${w.project_id}`} className="hover:text-ink">{project?.name}</Link> /
          </p>
          <h1 className="h1">{form.title.join(" ").toLowerCase().replace(/^./, (c) => c.toUpperCase())} <WaiverBadge w={w} /></h1>
          <p className="text-sm text-muted">
            {given ? `You waive to ${w.customer || "the GC"}` : `${w.claimant || "A supplier or sub"} waives to you`} · {money(w.payment_amount)} · {form.statute}
            {app && <> · <Link href={`/pay-apps/${app.id}`} className="text-brand hover:underline">Pay application #{app.number}</Link></>}
          </p>
        </div>
        <a href={`/lien-waivers/${id}/pdf`} target="_blank" className="btn-secondary">PDF to sign</a>
      </div>

      <section className={`rounded-lg px-4 py-3 text-sm ${form.unconditional ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand-dark"}`}>
        <p><b>{form.unconditional ? "Unconditional:" : "Conditional:"}</b> {form.when}</p>
        {form.unconditional && given && !paidAndCleared && <p className="mt-1">This gives up your lien rights for this amount the moment you sign it, paid or not.</p>}
        {w.notes && <p className="mt-1">{w.notes}</p>}
      </section>

      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Status</h2>
          <div className="flex flex-wrap gap-2">
            {given && w.status === "draft" && <StatusButton id={id} status="sent" label="Mark signed and sent" primary />}
            {!given && w.status !== "received" && <StatusButton id={id} status="received" label="Mark received" primary />}
            {w.status !== "draft" && <StatusButton id={id} status="draft" label={given ? "Back to draft" : "Back to requested"} />}
          </div>
        </div>
        <p className="text-sm text-muted">
          {given
            ? w.status === "draft" ? "Fill in the blanks, download the PDF, sign it, and send it to the GC. Then mark it here." : `Signed and sent ${shortDate(w.status_date)}. It's locked so the record matches what you signed.`
            : w.status === "received" ? `Received ${shortDate(w.status_date)}.` : "Download the PDF and send it to them to sign, or ask for theirs. Mark it received when it comes back."}
        </p>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-1 font-bold">The blanks on the form</h2>
        <p className="mb-3 text-sm text-muted">The wording of the form itself is set by Nevada law and can&apos;t be changed. These are the only parts you fill in.</p>
        <fieldset disabled={locked}>
          <ActionForm action={saveWaiverAction} submitLabel="Save">
            <input type="hidden" name="id" value={id} />
            <label className="block"><span className="label">Form</span>
              <select name="waiver_type" className="input" defaultValue={w.waiver_type}>
                {WAIVER_TYPES.map((t) => <option key={t} value={t}>{WAIVER_FORMS[t].short}</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <F name="property_name" label="Property name" v={w.property_name} />
              <F name="property_location" label="Property location" v={w.property_location} />
              <F name="claimant" label="Company signing (the undersigned)" v={w.claimant} />
              <F name="customer" label="Undersigned's customer" v={w.customer} />
              <F name="invoice_ref" label="Invoice / pay application number" v={w.invoice_ref} />
              <F name="payment_amount" label="Payment amount" v={w.payment_amount ? w.payment_amount.toFixed(2) : ""} num />
              {form.fields.includes("payment_period") && <F name="payment_period" label="Payment period" v={w.payment_period} />}
              {form.fields.includes("disputed_amount") && <F name="disputed_amount" label="Amount of disputed claims" v={w.disputed_amount ? w.disputed_amount.toFixed(2) : ""} num />}
              {!form.fields.includes("payment_period") && <input type="hidden" name="payment_period" value={w.payment_period} />}
              {!form.fields.includes("disputed_amount") && <input type="hidden" name="disputed_amount" value={w.disputed_amount} />}
              <label className="block"><span className="label">Dated</span><input name="waiver_date" type="date" defaultValue={w.waiver_date ?? ""} className="input" /></label>
              <div />
              <F name="signer_name" label="Signed by" v={w.signer_name} />
              <F name="signer_title" label="Title" v={w.signer_title} />
            </div>
            <label className="block"><span className="label">Notes (not printed)</span><textarea name="notes" defaultValue={w.notes} rows={2} className="input" /></label>
          </ActionForm>
        </fieldset>
      </section>

      <p className="text-xs text-muted">{BOUNCED_CHECK_RULE}</p>
      <NotLegalAdvice />

      {!locked && (
        <form action={deleteWaiverAction}>
          <input type="hidden" name="id" value={id} />
          <button className="text-sm text-bad hover:underline">Delete this waiver</button>
        </form>
      )}
    </div>
  );
}

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setWaiverStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={primary ? "btn-primary" : "btn-secondary"}>{label}</button>
    </form>
  );
}

function F({ name, label, v, num }: { name: string; label: string; v: string; num?: boolean }) {
  return <label className="block"><span className="label">{label}</span><input name={name} defaultValue={v} className={`input ${num ? "tabular-nums" : ""}`} inputMode={num ? "decimal" : undefined} /></label>;
}
