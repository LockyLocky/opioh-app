"use client";

import { useActionState, useMemo, useState } from "react";
import { saveContractAction } from "@/app/(app)/contracts/actions";
import { contractPrice, estimateTotals, problemsBeforeSending, scaleSov, sovTotal, type EstimateKind, type GcContract } from "@/lib/contracts";
import { money } from "@/lib/format";

export type CatalogForContract = {
  labor: { id: string; name: string; cost_rate: number; reg_rate: number }[];
  material: { id: string; name: string; unit: string; unit_cost: number }[];
  equipment: { id: string; name: string; unit: string; rate: number }[];
};

type Est = { kind: EstimateKind; ref_id: string | null; description: string; quantity: string; unit: string; unit_cost: string };
type Sov = { item_no: string; description: string; amount: string };

const KIND_LABEL: Record<EstimateKind, string> = { labor: "Labor", material: "Material", equipment: "Equipment", other: "Subs / other" };
const n = (v: string) => {
  const x = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(x) ? x : 0;
};
const digits = (v: string) => v.replace(/[^0-9.]/g, "");

// The contract builder: everything on one page, saved as one payload.
export function ContractEditor({ contract, catalog }: { contract: GcContract; catalog: CatalogForContract }) {
  const [state, action, pending] = useActionState(saveContractAction, {});
  const c = contract;
  const [f, setF] = useState({
    title: c.title, project_name: c.project_name, project_address: c.project_address,
    gc_name: c.gc_name, gc_contact_name: c.gc_contact_name, gc_contact_email: c.gc_contact_email,
    owner_name: c.owner_name, owner_address: c.owner_address, architect: c.architect,
    scope: c.scope, inclusions: c.inclusions, exclusions: c.exclusions, clarifications: c.clarifications,
    start_date: c.start_date ?? "", completion_date: c.completion_date ?? "", schedule_notes: c.schedule_notes,
    pricing: c.pricing, lump_sum: c.lump_sum ? String(c.lump_sum) : "", markup_pct: String(c.markup_pct), material_tax_pct: String(c.material_tax_pct),
    retainage_pct: String(c.retainage_pct), payment_terms: c.payment_terms, terms: c.terms, valid_until: c.valid_until ?? "",
    sub_signer_name: c.sub_signer_name, sub_signer_title: c.sub_signer_title,
  });
  const [est, setEst] = useState<Est[]>(c.estimate.map((l) => ({ ...l, quantity: String(l.quantity), unit_cost: String(l.unit_cost) })));
  const [sov, setSov] = useState<Sov[]>(c.sov.length ? c.sov.map((l) => ({ ...l, amount: String(l.amount) })) : [{ item_no: "1", description: "", amount: "" }]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const estimate = est.map((l) => ({ ...l, quantity: n(l.quantity), unit_cost: n(l.unit_cost) }));
  const sovRows = sov.map((l) => ({ ...l, amount: n(l.amount) }));
  const draft: GcContract = {
    ...c, ...f, start_date: f.start_date || null, completion_date: f.completion_date || null, valid_until: f.valid_until || null,
    lump_sum: n(f.lump_sum), markup_pct: n(f.markup_pct), material_tax_pct: n(f.material_tax_pct), retainage_pct: n(f.retainage_pct),
    estimate, sov: sovRows.filter((l) => l.description || l.amount),
  };
  const totals = estimateTotals(estimate, draft.markup_pct, draft.material_tax_pct);
  const price = contractPrice(draft);
  const sovSum = sovTotal(sovRows);
  const problems = problemsBeforeSending(draft);
  const margin = price > 0 && totals.cost > 0 ? (price - totals.cost) / price : null;

  const addFromBook = (v: string) => {
    if (!v) return;
    const [kind, id] = v.split(":") as [EstimateKind, string];
    let row: Est | null = null;
    if (kind === "labor") { const r = catalog.labor.find((x) => x.id === id); if (r) row = { kind, ref_id: r.id, description: r.name, quantity: "", unit: "hr", unit_cost: String(r.cost_rate) }; }
    if (kind === "material") { const r = catalog.material.find((x) => x.id === id); if (r) row = { kind, ref_id: r.id, description: r.name, quantity: "", unit: r.unit, unit_cost: String(r.unit_cost) }; }
    if (kind === "equipment") { const r = catalog.equipment.find((x) => x.id === id); if (r) row = { kind, ref_id: r.id, description: r.name, quantity: "", unit: r.unit, unit_cost: String(r.rate) }; }
    if (row) setEst((rs) => [...rs, row!]);
  };
  const updEst = (i: number, p: Partial<Est>) => setEst((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const updSov = (i: number, p: Partial<Sov>) => setSov((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const zeroCost = useMemo(() => catalog.labor.filter((r) => !r.cost_rate).length, [catalog.labor]);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="payload" value={JSON.stringify({ ...f, estimate, sov: sovRows })} />

      <Card title="Job and general contractor">
        <T label="Contract title" v={f.title} on={set("title")} wide />
        <T label="Project" v={f.project_name} on={set("project_name")} />
        <T label="Project address" v={f.project_address} on={set("project_address")} />
        <T label="General contractor" v={f.gc_name} on={set("gc_name")} />
        <T label="GC contact" v={f.gc_contact_name} on={set("gc_contact_name")} />
        <T label="GC contact email (gets the signing link)" v={f.gc_contact_email} on={set("gc_contact_email")} type="email" />
        <T label="Architect" v={f.architect} on={set("architect")} />
        <T label="Owner" v={f.owner_name} on={set("owner_name")} />
        <T label="Owner address (for lien notices)" v={f.owner_address} on={set("owner_address")} />
      </Card>

      <Card title="Scope of work" sub="What the GC is buying. Inclusions and exclusions go one per line.">
        <A label="Scope of work" v={f.scope} on={set("scope")} rows={4} placeholder="e.g. Complete electrical for the 2nd floor TI per plans E0.1-E4.2 dated 6/12 and Addendum 1." />
        <A label="Inclusions" v={f.inclusions} on={set("inclusions")} rows={5} placeholder={"Feeders from house panel to new panels\nLighting and controls per plans\nTesting and as-builts"} />
        <A label="Exclusions" v={f.exclusions} on={set("exclusions")} rows={5} placeholder={"Permit fees\nUtility company charges\nPatching and painting"} />
        <A label="Clarifications and assumptions" v={f.clarifications} on={set("clarifications")} rows={3} />
      </Card>

      <Card title="Schedule">
        <T label="Start" v={f.start_date} on={set("start_date")} type="date" />
        <T label="Substantial completion" v={f.completion_date} on={set("completion_date")} type="date" />
        <A label="Schedule notes" v={f.schedule_notes} on={set("schedule_notes")} rows={2} placeholder="e.g. About 10 weeks on site, one mobilization." />
      </Card>

      <section className="card p-4 sm:p-5">
        <h2 className="font-bold">Estimate <span className="text-sm font-normal text-muted">(yours only: the GC never sees this)</span></h2>
        <p className="mb-3 text-sm text-muted">Your cost from the price book: labor at your cost per hour, materials and equipment at price-book cost. Overhead and profit go on top. Once accepted, this becomes the job budget.</p>
        {zeroCost > 0 && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{zeroCost} labor rate{zeroCost === 1 ? " has" : "s have"} no cost per hour yet. Add it in Settings, Price book.</p>}
        <div className="space-y-2">
          {est.length > 0 && (
            <div className="hidden gap-2 text-xs font-semibold text-muted sm:flex">
              <span className="w-24">Type</span><span className="flex-1">Description</span><span className="w-20 text-right">Qty</span><span className="w-14">Unit</span><span className="w-24 text-right">Unit cost</span><span className="w-28 text-right">Cost</span><span className="w-11" />
            </div>
          )}
          {est.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <select aria-label="Type" className="input w-24 px-2" value={l.kind} onChange={(e) => updEst(i, { kind: e.target.value as EstimateKind })}>
                {(Object.keys(KIND_LABEL) as EstimateKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
              <input aria-label="Description" className="input min-w-0 flex-1" value={l.description} onChange={(e) => updEst(i, { description: e.target.value })} />
              <input aria-label="Quantity" className="input w-20 text-right tabular-nums" inputMode="decimal" value={l.quantity} onChange={(e) => updEst(i, { quantity: digits(e.target.value) })} placeholder={l.kind === "labor" ? "hours" : "qty"} />
              <input aria-label="Unit" className="input w-14 px-2" value={l.unit} onChange={(e) => updEst(i, { unit: e.target.value })} />
              <input aria-label="Unit cost" className="input w-24 text-right tabular-nums" inputMode="decimal" value={l.unit_cost} onChange={(e) => updEst(i, { unit_cost: digits(e.target.value) })} />
              <span className="w-28 text-right text-sm tabular-nums">{money(n(l.quantity) * n(l.unit_cost))}</span>
              <button type="button" aria-label="Remove line" className="btn-secondary w-11 px-0 text-muted" onClick={() => setEst((rs) => rs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <select aria-label="Add from price book" className="input w-auto min-w-56" value="" onChange={(e) => addFromBook(e.target.value)}>
            <option value="">+ Add from price book...</option>
            <optgroup label="Labor (cost per hour)">{catalog.labor.map((r) => <option key={r.id} value={`labor:${r.id}`}>{r.name} · {money(r.cost_rate)}/hr</option>)}</optgroup>
            <optgroup label="Materials">{catalog.material.map((r) => <option key={r.id} value={`material:${r.id}`}>{r.name} · {money(r.unit_cost)}/{r.unit}</option>)}</optgroup>
            <optgroup label="Equipment">{catalog.equipment.map((r) => <option key={r.id} value={`equipment:${r.id}`}>{r.name} · {money(r.rate)}/{r.unit}</option>)}</optgroup>
          </select>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setEst((rs) => [...rs, { kind: "material", ref_id: null, description: "", quantity: "1", unit: "lot", unit_cost: "" }])}>+ Lump material line</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setEst((rs) => [...rs, { kind: "other", ref_id: null, description: "", quantity: "1", unit: "lot", unit_cost: "" }])}>+ Sub or other cost</button>
        </div>
        <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <div className="grid grid-cols-2 gap-3">
            <T label="Overhead and profit %" v={f.markup_pct} on={set("markup_pct")} num />
            <T label="Sales tax on materials %" v={f.material_tax_pct} on={set("material_tax_pct")} num />
          </div>
          <dl className="space-y-1 text-sm">
            <Row k={`Labor (${totals.laborHours.toLocaleString("en-US")} hrs)`} v={totals.labor} />
            <Row k="Materials" v={totals.material} />
            {totals.materialTax > 0 && <Row k="Sales tax on materials" v={totals.materialTax} />}
            <Row k="Equipment" v={totals.equipment} />
            <Row k="Subs and other" v={totals.other} />
            <Row k="Your cost" v={totals.cost} bold />
            <Row k={`Overhead and profit (${n(f.markup_pct)}%)`} v={totals.markup} />
            <Row k="Estimated price" v={totals.price} bold />
          </dl>
        </div>
      </section>

      <section className="card space-y-4 p-4 sm:p-5">
        <h2 className="font-bold">Contract price</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="pricing_choice" checked={f.pricing === "estimate"} onChange={() => setF((x) => ({ ...x, pricing: "estimate" }))} className="h-4 w-4 accent-brand" /> Use the estimated price ({money(totals.price)})</label>
          <label className="flex items-center gap-2"><input type="radio" name="pricing_choice" checked={f.pricing === "lump_sum"} onChange={() => setF((x) => ({ ...x, pricing: "lump_sum" }))} className="h-4 w-4 accent-brand" /> Type a lump sum</label>
        </div>
        {f.pricing === "lump_sum" && <div className="max-w-xs"><T label="Lump sum price" v={f.lump_sum} on={(e) => setF((x) => ({ ...x, lump_sum: digits(e.target.value) }))} num /></div>}
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-brand-soft px-4 py-3">
          <span className="font-semibold text-brand-dark">Contract price</span>
          <span className="text-2xl font-bold tabular-nums text-brand-dark">{money(price)}</span>
        </div>
        {margin !== null && <p className="text-sm text-muted">Gross margin over your estimated cost: <b className={margin < 0.08 ? "text-bad" : "text-ink"}>{Math.round(margin * 1000) / 10}%</b> ({money(price - totals.cost)})</p>}
      </section>

      <section className="card space-y-3 p-4 sm:p-5">
        <div>
          <h2 className="font-bold">Schedule of values</h2>
          <p className="text-sm text-muted">The lines you bill against each month on your pay applications. They have to add up to the contract price.</p>
        </div>
        {sov.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input aria-label="Item number" className="input w-16" value={r.item_no} onChange={(e) => updSov(i, { item_no: e.target.value })} />
            <input aria-label="Description" className="input min-w-0 flex-1" placeholder="e.g. Branch rough-in, level 2" value={r.description} onChange={(e) => updSov(i, { description: e.target.value })} />
            <input aria-label="Scheduled value" className="input w-36 text-right tabular-nums" inputMode="decimal" value={r.amount} onChange={(e) => updSov(i, { amount: digits(e.target.value) })} />
            <button type="button" aria-label="Remove line" className="btn-secondary w-11 px-0 text-muted" onClick={() => setSov((rs) => rs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setSov((rs) => [...rs, { item_no: String(rs.length + 1), description: "", amount: "" }])}>+ Add line</button>
          {price > 0 && Math.abs(sovSum - price) > 0.005 && sov.length > 0 && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setSov((rs) => scaleSov(rs.map((r) => ({ ...r, amount: n(r.amount) })), price).map((r) => ({ ...r, amount: r.amount.toFixed(2) })))}>
              Spread {money(price)} across these lines
            </button>
          )}
        </div>
        <div className="flex justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">Total</span>
          <span className={`font-bold tabular-nums ${Math.abs(sovSum - price) > 0.005 ? "text-warn" : ""}`}>{money(sovSum)}</span>
        </div>
      </section>

      <Card title="Payment and terms" sub="The default wording has been reviewed by an attorney. Change it to fit your company; your edits carry over to your next contract. Not legal advice for a specific job.">
        <T label="Retainage %" v={f.retainage_pct} on={set("retainage_pct")} num />
        <T label="Proposal valid until" v={f.valid_until} on={set("valid_until")} type="date" />
        <A label="Payment terms" v={f.payment_terms} on={set("payment_terms")} rows={4} />
        <A label="Terms and conditions" v={f.terms} on={set("terms")} rows={10} />
        <p className="text-xs text-muted sm:col-span-2">Nevada limits retention to 5% of each progress payment on most private jobs (NRS 624.609 and 624.624), unless the contract allows less.</p>
        <T label="Signed for you by" v={f.sub_signer_name} on={set("sub_signer_name")} />
        <T label="Title" v={f.sub_signer_title} on={set("sub_signer_title")} />
      </Card>

      <div className="sticky bottom-20 z-10 card flex flex-wrap items-center justify-between gap-3 p-3 shadow-sm md:bottom-4">
        <div className="min-w-0 text-sm">
          {state.error ? <p className="text-bad">{state.error}</p>
            : state.ok && !pending ? <p className="text-brand-dark">{state.ok} {problems.length ? `Before sending: ${problems[0]}` : "Ready to send."}</p>
            : problems.length ? <p className="text-muted">Before sending: {problems[0]}</p> : <p className="text-brand-dark">Ready to send once saved.</p>}
        </div>
        <button className="btn-primary" disabled={pending}>{pending ? "Saving..." : "Save draft"}</button>
      </div>
    </form>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="font-bold">{title}</h2>
      {sub && <p className="text-sm text-muted">{sub}</p>}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function T({ label, v, on, type, num, wide }: { label: string; v: string; on: (e: React.ChangeEvent<HTMLInputElement>) => void; type?: string; num?: boolean; wide?: boolean }) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input" value={v} onChange={on} type={type} inputMode={num ? "decimal" : undefined} />
    </div>
  );
}

function A({ label, v, on, rows, placeholder }: { label: string; v: string; on: (e: React.ChangeEvent<HTMLTextAreaElement>) => void; rows: number; placeholder?: string }) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div className="sm:col-span-2">
      <label className="label" htmlFor={id}>{label}</label>
      <textarea id={id} className="input" rows={rows} value={v} onChange={on} placeholder={placeholder} />
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return <div className={`flex justify-between gap-3 ${bold ? "border-t border-line pt-1 font-semibold" : "text-muted"}`}><dt>{k}</dt><dd className="tabular-nums text-ink">{money(v)}</dd></div>;
}
