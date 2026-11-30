"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { saveTicket } from "@/app/(app)/tickets/actions";
import { priceTicket } from "@/lib/pricing";
import { money } from "@/lib/format";
import type { Equipment, EquipmentLine, LaborLine, LaborRate, Markups, Material, MaterialLine, Project, TicketInput } from "@/lib/types";

type Props = {
  id?: string;
  initial: TicketInput;
  projects: Project[];
  laborRates: LaborRate[];
  materials: Material[];
  equipment: Equipment[];
  markups: Markups;
  showPrices: boolean; // office staff see and edit prices; foremen just log quantities
  lockQuantities: boolean; // after the GC signs
};

// Numbers are kept as strings while typing so "1." or "" don't get mangled.
type Num = string;
type LaborRow = Omit<LaborLine, "workers" | "reg_hours" | "ot_hours" | "dt_hours" | "reg_rate" | "ot_rate" | "dt_rate"> &
  { workers: Num; reg_hours: Num; ot_hours: Num; dt_hours: Num; reg_rate: Num; ot_rate: Num; dt_rate: Num };
type MatRow = Omit<MaterialLine, "quantity" | "unit_cost"> & { quantity: Num; unit_cost: Num };
type EqRow = Omit<EquipmentLine, "quantity" | "rate"> & { quantity: Num; rate: Num };

const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const toNum = (v: Num) => (v.trim() === "" ? 0 : Number(v) || 0);
const toPrice = (v: Num) => (v.trim() === "" ? null : Number(v) || 0);

export function TicketForm(p: Props) {
  const [state, action, pending] = useActionState(saveTicket, {});
  const [projectId, setProjectId] = useState(p.initial.project_id || (p.projects.length === 1 ? p.projects[0].id : ""));
  const [workDate, setWorkDate] = useState(p.initial.work_date);
  const [title, setTitle] = useState(p.initial.title);
  const [description, setDescription] = useState(p.initial.description);
  const [gcRef, setGcRef] = useState(p.initial.gc_reference);
  const [labor, setLabor] = useState<LaborRow[]>(
    p.initial.labor.map((l) => ({ ...l, workers: str(l.workers), reg_hours: str(l.reg_hours), ot_hours: str(l.ot_hours), dt_hours: str(l.dt_hours), reg_rate: str(l.reg_rate), ot_rate: str(l.ot_rate), dt_rate: str(l.dt_rate) }))
  );
  const [mats, setMats] = useState<MatRow[]>(p.initial.materials.map((m) => ({ ...m, quantity: str(m.quantity), unit_cost: str(m.unit_cost) })));
  const [eqs, setEqs] = useState<EqRow[]>(p.initial.equipment.map((e) => ({ ...e, quantity: str(e.quantity), rate: str(e.rate) })));

  const activeRates = p.laborRates.filter((r) => r.active);
  const lock = p.lockQuantities;

  const payload: TicketInput = useMemo(() => ({
    project_id: projectId, work_date: workDate, title, description, gc_reference: gcRef,
    labor: labor.map((l) => ({ ...l, workers: toNum(l.workers), reg_hours: toNum(l.reg_hours), ot_hours: toNum(l.ot_hours), dt_hours: toNum(l.dt_hours), reg_rate: toNum(l.reg_rate), ot_rate: toNum(l.ot_rate), dt_rate: toNum(l.dt_rate) })),
    materials: mats.map((m) => ({ ...m, quantity: toNum(m.quantity), unit_cost: toPrice(m.unit_cost) })),
    equipment: eqs.map((e) => ({ ...e, quantity: toNum(e.quantity), rate: toPrice(e.rate) })),
  }), [projectId, workDate, title, description, gcRef, labor, mats, eqs]);
  const price = priceTicket(payload, p.markups);

  const upd = <T,>(set: React.Dispatch<React.SetStateAction<T[]>>, i: number, patch: Partial<T>) =>
    set((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const del = <T,>(set: React.Dispatch<React.SetStateAction<T[]>>, i: number) => set((rows) => rows.filter((_, j) => j !== i));

  const addLabor = () => {
    const r = activeRates[0];
    setLabor((rows) => [...rows, {
      labor_rate_id: r?.id ?? null, description: r?.name ?? "", workers: "1", reg_hours: "8", ot_hours: "", dt_hours: "",
      reg_rate: str(r?.reg_rate ?? 0), ot_rate: str(r?.ot_rate ?? 0), dt_rate: str(r?.dt_rate ?? 0),
    }]);
  };
  const pickRate = (i: number, rateId: string) => {
    const r = p.laborRates.find((x) => x.id === rateId);
    if (r) upd(setLabor, i, { labor_rate_id: r.id, description: r.name, reg_rate: str(r.reg_rate), ot_rate: str(r.ot_rate), dt_rate: str(r.dt_rate) });
  };
  const typeMaterial = (i: number, text: string) => {
    const m = p.materials.find((x) => x.name.toLowerCase() === text.trim().toLowerCase());
    if (m) upd(setMats, i, { description: m.name, material_id: m.id, unit: m.unit, unit_cost: str(m.unit_cost) });
    else upd(setMats, i, { description: text, material_id: null, ...(mats[i]?.material_id ? { unit_cost: "" } : {}) });
  };
  const typeEquipment = (i: number, text: string) => {
    const e = p.equipment.find((x) => x.name.toLowerCase() === text.trim().toLowerCase());
    if (e) upd(setEqs, i, { description: e.name, equipment_id: e.id, unit: e.unit, rate: str(e.rate) });
    else upd(setEqs, i, { description: text, equipment_id: null, ...(eqs[i]?.equipment_id ? { rate: "" } : {}) });
  };

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {p.id && <input type="hidden" name="id" value={p.id} />}

      {lock && (
        <p className="rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900">
          The GC has signed this ticket, so hours and quantities are locked. You can still fill in or correct prices.
        </p>
      )}

      <section className="card space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="project">Project</label>
            {p.projects.length === 0 ? (
              <p className="text-sm text-muted">No projects yet. <Link href="/projects" className="font-semibold text-brand">Add one first</Link>.</p>
            ) : (
              <select id="project" className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={lock} required>
                <option value="">Choose a project...</option>
                {p.projects.filter((x) => x.active || x.id === projectId).map((x) => (
                  <option key={x.id} value={x.id}>{x.name}{x.gc_name ? ` (${x.gc_name})` : ""}</option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="label" htmlFor="work_date">Date of work</label>
            <input id="work_date" type="date" className="input" value={workDate} onChange={(e) => setWorkDate(e.target.value)} disabled={lock} required />
          </div>
          <div>
            <label className="label" htmlFor="gc_ref">GC reference <span className="font-normal normal-case">(optional)</span></label>
            <input id="gc_ref" className="input" placeholder="RFI, ASI, directive #" value={gcRef} onChange={(e) => setGcRef(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="title">What was the extra work?</label>
            <input id="title" className="input" placeholder="e.g. Relocate 6 receptacles at nurse station" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="desc">Details</label>
            <textarea id="desc" rows={3} className="input" placeholder="Who asked for it, where, and why it is outside the contract" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
      </section>

      {/* Labor */}
      <Section title="Labor" total={p.showPrices ? price.labor : undefined} onAdd={lock ? undefined : addLabor} addLabel="Add crew">
        {labor.map((l, i) => (
          <div key={i} className="rounded-lg border border-line p-3">
            <div className="flex gap-2">
              <select aria-label="Classification" className="input" value={l.labor_rate_id ?? ""} onChange={(e) => pickRate(i, e.target.value)} disabled={lock}>
                {!l.labor_rate_id && <option value="">{l.description || "Choose..."}</option>}
                {p.laborRates.filter((r) => r.active || r.id === l.labor_rate_id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              {!lock && <RemoveBtn onClick={() => del(setLabor, i)} />}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              <NumField label="Workers" value={l.workers} onChange={(v) => upd(setLabor, i, { workers: v })} disabled={lock} />
              <NumField label="Reg hrs" value={l.reg_hours} onChange={(v) => upd(setLabor, i, { reg_hours: v })} disabled={lock} />
              <NumField label="OT hrs" value={l.ot_hours} onChange={(v) => upd(setLabor, i, { ot_hours: v })} disabled={lock} />
              <NumField label="DT hrs" value={l.dt_hours} onChange={(v) => upd(setLabor, i, { dt_hours: v })} disabled={lock} />
            </div>
            {p.showPrices && (
              <div className="mt-2 grid grid-cols-4 items-end gap-2">
                <NumField label="Reg $/hr" value={l.reg_rate} onChange={(v) => upd(setLabor, i, { reg_rate: v })} />
                <NumField label="OT $/hr" value={l.ot_rate} onChange={(v) => upd(setLabor, i, { ot_rate: v })} />
                <NumField label="DT $/hr" value={l.dt_rate} onChange={(v) => upd(setLabor, i, { dt_rate: v })} />
                <p className="pb-3 text-right text-sm font-semibold tabular-nums">{money(toNum(l.workers) * (toNum(l.reg_hours) * toNum(l.reg_rate) + toNum(l.ot_hours) * toNum(l.ot_rate) + toNum(l.dt_hours) * toNum(l.dt_rate)))}</p>
              </div>
            )}
          </div>
        ))}
        {labor.length === 0 && <Empty text="No labor added" />}
      </Section>

      {/* Materials */}
      <datalist id="material-list">{p.materials.filter((m) => m.active).map((m) => <option key={m.id} value={m.name} />)}</datalist>
      <Section title="Materials" total={p.showPrices ? price.materials : undefined} onAdd={lock ? undefined : () => setMats((r) => [...r, { material_id: null, description: "", quantity: "1", unit: "ea", unit_cost: "" }])} addLabel="Add material">
        {mats.map((m, i) => (
          <div key={i} className="rounded-lg border border-line p-3">
            <div className="flex gap-2">
              <input aria-label="Material" list="material-list" className="input" placeholder="Start typing, or describe it" value={m.description} onChange={(e) => typeMaterial(i, e.target.value)} disabled={lock} />
              {!lock && <RemoveBtn onClick={() => del(setMats, i)} />}
            </div>
            <div className={`mt-2 grid gap-2 ${p.showPrices ? "grid-cols-4" : "grid-cols-2"}`}>
              <NumField label="Qty" value={m.quantity} onChange={(v) => upd(setMats, i, { quantity: v })} disabled={lock} />
              <div><span className="label">Unit</span><input aria-label="Unit" className="input" value={m.unit} onChange={(e) => upd(setMats, i, { unit: e.target.value })} disabled={lock || !!m.material_id} /></div>
              {p.showPrices && <NumField label="Unit cost" value={m.unit_cost} placeholder="needed" onChange={(v) => upd(setMats, i, { unit_cost: v })} />}
              {p.showPrices && <p className="self-end pb-3 text-right text-sm font-semibold tabular-nums">{m.unit_cost === "" ? <span className="text-warn">No price</span> : money(toNum(m.quantity) * toNum(m.unit_cost))}</p>}
            </div>
            {!p.showPrices && !m.material_id && m.description && <p className="mt-1 text-xs text-muted">Not in the price book. The office will price it.</p>}
          </div>
        ))}
        {mats.length === 0 && <Empty text="No materials added" />}
      </Section>

      {/* Equipment */}
      <datalist id="equipment-list">{p.equipment.filter((e) => e.active).map((e) => <option key={e.id} value={e.name} />)}</datalist>
      <Section title="Equipment" total={p.showPrices ? price.equipment : undefined} onAdd={lock ? undefined : () => setEqs((r) => [...r, { equipment_id: null, description: "", quantity: "1", unit: "day", rate: "" }])} addLabel="Add equipment">
        {eqs.map((e, i) => (
          <div key={i} className="rounded-lg border border-line p-3">
            <div className="flex gap-2">
              <input aria-label="Equipment" list="equipment-list" className="input" placeholder="Lift, truck, core drill..." value={e.description} onChange={(ev) => typeEquipment(i, ev.target.value)} disabled={lock} />
              {!lock && <RemoveBtn onClick={() => del(setEqs, i)} />}
            </div>
            <div className={`mt-2 grid gap-2 ${p.showPrices ? "grid-cols-4" : "grid-cols-2"}`}>
              <NumField label="Qty" value={e.quantity} onChange={(v) => upd(setEqs, i, { quantity: v })} disabled={lock} />
              <div>
                <span className="label">Unit</span>
                <select aria-label="Unit" className="input" value={e.unit} onChange={(ev) => upd(setEqs, i, { unit: ev.target.value })} disabled={lock || !!e.equipment_id}>
                  <option value="hr">hr</option><option value="day">day</option><option value="week">week</option><option value="ea">ea</option>
                </select>
              </div>
              {p.showPrices && <NumField label="Rate" value={e.rate} placeholder="needed" onChange={(v) => upd(setEqs, i, { rate: v })} />}
              {p.showPrices && <p className="self-end pb-3 text-right text-sm font-semibold tabular-nums">{e.rate === "" ? <span className="text-warn">No price</span> : money(toNum(e.quantity) * toNum(e.rate))}</p>}
            </div>
          </div>
        ))}
        {eqs.length === 0 && <Empty text="No equipment added" />}
      </Section>

      {p.showPrices && (
        <section className="card p-4 text-sm sm:p-5">
          <Row k="Labor, materials and equipment" v={price.labor + price.materials + price.equipment} />
          <Row k={`Sales tax on materials (${p.markups.material_tax_pct}%)`} v={price.materialTax} />
          <Row k="Markup" v={price.markup} />
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-base font-bold"><span>Change order total</span><span className="tabular-nums">{money(price.total)}</span></div>
          {price.needsPricing && <p className="mt-2 text-xs text-warn">Some lines have no price yet. You can save now and price them later.</p>}
        </section>
      )}

      {state.error && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{state.error}</p>}

      <div className="sticky bottom-20 z-10 flex gap-3 md:bottom-4">
        <button className="btn-primary flex-1 shadow-lg sm:flex-none sm:px-8" disabled={pending}>{pending ? "Saving..." : p.id ? "Save changes" : "Save ticket"}</button>
        <Link href={p.id ? `/tickets/${p.id}` : "/board"} className="btn-secondary bg-white shadow-lg">Cancel</Link>
      </div>
    </form>
  );
}

function Section({ title, total, onAdd, addLabel, children }: { title: string; total?: number; onAdd?: () => void; addLabel: string; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold">{title}</h2>
        {total !== undefined && <span className="text-sm font-semibold tabular-nums text-muted">{money(total)}</span>}
      </div>
      <div className="space-y-3">{children}</div>
      {onAdd && <button type="button" onClick={onAdd} className="btn-secondary mt-3 w-full border-dashed">+ {addLabel}</button>}
    </section>
  );
}

function NumField({ label, value, onChange, disabled, placeholder }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string }) {
  return (
    <label className="block">
      <span className="label truncate">{label}</span>
      <input className="input tabular-nums" inputMode="decimal" value={value} placeholder={placeholder} disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} />
    </label>
  );
}

function RemoveBtn({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label="Remove line" className="btn-secondary shrink-0 px-3 text-muted">✕</button>;
}

const Empty = ({ text }: { text: string }) => <p className="py-1 text-sm text-muted">{text}</p>;
const Row = ({ k, v }: { k: string; v: number }) => (
  <div className="flex justify-between py-0.5 text-muted"><span>{k}</span><span className="tabular-nums">{money(v)}</span></div>
);
