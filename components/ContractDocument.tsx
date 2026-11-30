import { contractNo, contractPrice, lines, sovTotal, type GcContract } from "@/lib/contracts";
import { money, shortDate } from "@/lib/format";

// The proposal as the GC sees it: scope, price, schedule of values, terms.
// Never the estimate. Used on the signing page and on a sent contract.
export function ContractDocument({ c, company }: { c: GcContract; company: { name: string; address: string; phone: string; license_no: string } }) {
  const price = contractPrice(c);
  const inc = lines(c.inclusions), exc = lines(c.exclusions);
  return (
    <article className="card divide-y divide-line text-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
        <div>
          <p className="text-lg font-bold">{company.name}</p>
          <p className="text-muted">{[company.address, company.phone, company.license_no].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-dark">Proposal and contract</p>
          <p className="font-semibold">{contractNo(c.number)}</p>
        </div>
      </header>
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <Field k="To" v={[c.gc_name, c.gc_contact_name && `Attn: ${c.gc_contact_name}`].filter(Boolean).join("\n")} />
        <Field k="Project" v={[c.project_name, c.project_address].filter(Boolean).join("\n")} />
        {(c.owner_name || c.owner_address) && <Field k="Owner" v={[c.owner_name, c.owner_address].filter(Boolean).join("\n")} />}
        {c.architect && <Field k="Architect" v={c.architect} />}
        <Field k="Date" v={shortDate(c.sent_at ?? c.created_at)} />
        {c.valid_until && <Field k="Valid until" v={shortDate(c.valid_until)} />}
      </div>
      <Section title="Scope of work"><p className="whitespace-pre-line">{c.scope}</p></Section>
      {inc.length > 0 && <Section title="Inclusions"><ul className="list-disc space-y-0.5 pl-5">{inc.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>}
      {exc.length > 0 && <Section title="Exclusions"><ul className="list-disc space-y-0.5 pl-5">{exc.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>}
      {c.clarifications.trim() && <Section title="Clarifications and assumptions"><p className="whitespace-pre-line">{c.clarifications}</p></Section>}
      {(c.start_date || c.completion_date || c.schedule_notes.trim()) && (
        <Section title="Schedule">
          <p>{[c.start_date && `Start ${shortDate(c.start_date)}`, c.completion_date && `Substantial completion ${shortDate(c.completion_date)}`].filter(Boolean).join(" · ")}</p>
          {c.schedule_notes.trim() && <p className="whitespace-pre-line text-muted">{c.schedule_notes}</p>}
        </Section>
      )}
      <Section title="Contract price and schedule of values">
        <div className="mb-3 flex items-baseline justify-between rounded-lg bg-brand-soft px-4 py-3">
          <span className="font-semibold text-brand-dark">Contract price</span>
          <span className="text-xl font-bold tabular-nums text-brand-dark">{money(price)}</span>
        </div>
        <table className="w-full">
          <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-2 font-medium">Item</th><th className="px-2 py-1 font-medium">Description of work</th><th className="py-1 pl-2 text-right font-medium">Scheduled value</th></tr></thead>
          <tbody>
            {c.sov.map((l, i) => (
              <tr key={i} className="border-t border-line/70"><td className="py-1.5 pr-2 align-top">{l.item_no}</td><td className="px-2 py-1.5">{l.description}</td><td className="py-1.5 pl-2 text-right tabular-nums">{money(l.amount)}</td></tr>
            ))}
            <tr className="border-t border-line font-semibold"><td /><td className="px-2 py-1.5">Total</td><td className="py-1.5 pl-2 text-right tabular-nums">{money(sovTotal(c.sov))}</td></tr>
          </tbody>
        </table>
      </Section>
      <Section title="Payment terms">
        <p className="font-semibold">Retainage: {c.retainage_pct}%</p>
        {c.payment_terms.trim() && <p className="whitespace-pre-line">{c.payment_terms}</p>}
      </Section>
      {c.terms.trim() && <Section title="Terms and conditions"><p className="whitespace-pre-line text-xs leading-relaxed text-muted">{c.terms}</p></Section>}
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <div>
          <p className="label">Submitted by {company.name}</p>
          <p>{[c.sub_signer_name, c.sub_signer_title].filter(Boolean).join(", ") || "-"}</p>
          {c.sent_at && <p className="text-xs text-muted">{shortDate(c.sent_at)}</p>}
        </div>
        <div>
          <p className="label">Accepted by {c.gc_name || "the contractor"}</p>
          {c.status === "accepted" ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.gc_signature && <img src={c.gc_signature} alt={`Signature of ${c.gc_signer_name}`} className="h-16 w-auto" />}
              <p>{[c.gc_signer_name, c.gc_signer_title].filter(Boolean).join(", ")}</p>
              <p className="text-xs text-muted">{c.accept_method === "paper" ? "Signed on paper" : "Signed online"}, {shortDate(c.accepted_at)}</p>
            </>
          ) : <p className="text-muted">Not signed yet</p>}
        </div>
      </div>
    </article>
  );
}

function Field({ k, v }: { k: string; v: string }) {
  return <div><p className="label">{k}</p><p className="whitespace-pre-line">{v || "-"}</p></div>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-1 p-4 sm:p-5"><h3 className="text-xs font-bold uppercase tracking-wide text-muted">{title}</h3>{children}</section>;
}
