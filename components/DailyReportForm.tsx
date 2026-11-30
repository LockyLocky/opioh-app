"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { saveReport } from "@/app/(app)/reports/actions";
import type { CrewLine, DailyReportInput, LaborRate, Project } from "@/lib/types";

type Props = {
  id?: string;
  initial: DailyReportInput;
  projects: Project[];
  laborRates: LaborRate[];
  lastCrew: Record<string, CrewLine[]>; // most recent crew per project, to copy forward
};

type Row = Omit<CrewLine, "workers" | "hours" | "ot_hours"> & { workers: string; hours: string; ot_hours: string };
const str = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? "" : String(v));
const toNum = (v: string) => (v.trim() === "" ? 0 : Number(v) || 0);
const toRows = (c: CrewLine[]): Row[] => c.map((x) => ({ ...x, workers: String(x.workers), hours: str(x.hours), ot_hours: str(x.ot_hours) }));

const WEATHER = ["Clear", "Partly cloudy", "Overcast", "Windy", "Rain", "Snow", "Hot", "Freezing", "Smoke / haze"];

export function DailyReportForm(p: Props) {
  const [state, action, pending] = useActionState(saveReport, {});
  const [v, setV] = useState({
    ...p.initial,
    project_id: p.initial.project_id || (p.projects.length === 1 ? p.projects[0].id : ""),
    temp_high: str(p.initial.temp_high), temp_low: str(p.initial.temp_low), delay_hours: str(p.initial.delay_hours),
  });
  const [crew, setCrew] = useState<Row[]>(toRows(p.initial.crew));
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));
  const rates = p.laborRates.filter((r) => r.active);
  const copyable = !p.id && crew.length === 0 && (p.lastCrew[v.project_id]?.length ?? 0) > 0;

  const payload: DailyReportInput = useMemo(() => ({
    ...v,
    temp_high: v.temp_high === "" ? null : Number(v.temp_high), temp_low: v.temp_low === "" ? null : Number(v.temp_low),
    delay_hours: toNum(v.delay_hours),
    crew: crew.map((c) => ({ ...c, workers: toNum(c.workers), hours: toNum(c.hours), ot_hours: toNum(c.ot_hours) })),
  }), [v, crew]);
  const manHours = payload.crew.reduce((s, c) => s + c.workers * (c.hours + c.ot_hours), 0);

  const upd = (i: number, patch: Partial<Row>) => setCrew((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addCrew = () => {
    const r = rates[0];
    setCrew((rows) => [...rows, { labor_rate_id: r?.id ?? null, classification: r?.name ?? "", workers: "1", hours: "8", ot_hours: "", names: "" }]);
  };
  const toggleWeather = (w: string) => {
    const parts = v.weather.split(",").map((x) => x.trim()).filter(Boolean);
    set({ weather: (parts.includes(w) ? parts.filter((x) => x !== w) : [...parts, w]).join(", ") });
  };

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      {p.id && <input type="hidden" name="id" value={p.id} />}

      <section className="card space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="project">Project</label>
            {p.projects.length === 0 ? (
              <p className="text-sm text-muted">No projects yet. <Link href="/projects" className="font-semibold text-brand">Add one first</Link>.</p>
            ) : (
              <select id="project" className="input" value={v.project_id} onChange={(e) => set({ project_id: e.target.value })} required>
                <option value="">Choose a project...</option>
                {p.projects.filter((x) => x.active || x.id === v.project_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )}
          </div>
          <div>
            <label className="label" htmlFor="date">Date</label>
            <input id="date" type="date" className="input" value={v.report_date} onChange={(e) => set({ report_date: e.target.value })} required />
          </div>
        </div>
        <div>
          <span className="label">Weather</span>
          <div className="flex flex-wrap gap-2">
            {WEATHER.map((w) => {
              const on = v.weather.split(",").map((x) => x.trim()).includes(w);
              return (
                <button key={w} type="button" onClick={() => toggleWeather(w)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line bg-white text-muted"}`}>
                  {w}
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-xs">
            <Num label="High °F" value={v.temp_high} onChange={(x) => set({ temp_high: x })} />
            <Num label="Low °F" value={v.temp_low} onChange={(x) => set({ temp_low: x })} />
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-bold">Crew on site</h2>
          {manHours > 0 && <span className="text-sm text-muted">{manHours.toLocaleString("en-US")} man-hours</span>}
        </div>
        {copyable && (
          <button type="button" onClick={() => setCrew(toRows(p.lastCrew[v.project_id]))} className="btn-secondary mb-3 w-full">
            Same crew as last report ({p.lastCrew[v.project_id].reduce((s, c) => s + c.workers, 0)} people)
          </button>
        )}
        <div className="space-y-3">
          {crew.map((c, i) => (
            <div key={i} className="rounded-lg border border-line p-3">
              <div className="flex gap-2">
                <select aria-label="Classification" className="input" value={c.labor_rate_id ?? ""}
                  onChange={(e) => { const r = p.laborRates.find((x) => x.id === e.target.value); if (r) upd(i, { labor_rate_id: r.id, classification: r.name }); }}>
                  {!c.labor_rate_id && <option value="">{c.classification || "Choose..."}</option>}
                  {p.laborRates.filter((r) => r.active || r.id === c.labor_rate_id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <button type="button" onClick={() => setCrew((rows) => rows.filter((_, j) => j !== i))} aria-label="Remove line" className="btn-secondary shrink-0 px-3 text-muted">✕</button>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Num label="People" value={c.workers} onChange={(x) => upd(i, { workers: x })} />
                <Num label="Hours each" value={c.hours} onChange={(x) => upd(i, { hours: x })} />
                <Num label="OT hours each" value={c.ot_hours} onChange={(x) => upd(i, { ot_hours: x })} />
              </div>
              <input aria-label="Names" className="input mt-2" placeholder="Names (optional)" value={c.names} onChange={(e) => upd(i, { names: e.target.value })} />
            </div>
          ))}
          {crew.length === 0 && !copyable && <p className="py-1 text-sm text-muted">No crew added</p>}
        </div>
        <button type="button" onClick={addCrew} className="btn-secondary mt-3 w-full border-dashed">+ Add crew</button>
      </section>

      <section className="card space-y-4 p-4 sm:p-5">
        <Text id="work" label="Work performed" rows={4} placeholder="Areas and tasks, e.g. Level 2 east: pulled feeders to LP-2A, set 14 troffers in rooms 210-216" value={v.work_performed} onChange={(x) => set({ work_performed: x })} />
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-3">
            <Text id="delays" label="Delays and problems" rows={3} placeholder="Waiting on other trades, access, missing info, extra work directed by the GC" value={v.delays} onChange={(x) => set({ delays: x })} />
          </div>
          <Num label="Hours lost" value={v.delay_hours} onChange={(x) => set({ delay_hours: x })} />
        </div>
        <Text id="deliveries" label="Deliveries and equipment" rows={2} placeholder="Materials received, rentals on or off site" value={v.deliveries} onChange={(x) => set({ deliveries: x })} />
        <Text id="visitors" label="Inspections, visitors and meetings" rows={2} placeholder="Rough-in inspection passed, GC super walk, owner rep on site" value={v.visitors} onChange={(x) => set({ visitors: x })} />
        <Text id="safety" label="Safety" rows={2} placeholder="Toolbox talk topic, incidents or near misses" value={v.safety} onChange={(x) => set({ safety: x })} />
      </section>

      {state.error && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{state.error}</p>}

      <div className="sticky bottom-20 z-10 flex gap-3 md:bottom-4">
        <button className="btn-primary flex-1 shadow-lg sm:flex-none sm:px-8" disabled={pending}>{pending ? "Saving..." : p.id ? "Save changes" : "Save report"}</button>
        <Link href={p.id ? `/reports/${p.id}` : "/reports"} className="btn-secondary bg-white shadow-lg">Cancel</Link>
      </div>
    </form>
  );
}

function Num({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="label truncate">{label}</span>
      <input className="input tabular-nums" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9.\-]/g, ""))} />
    </label>
  );
}

function Text({ id, label, rows, placeholder, value, onChange }: { id: string; label: string; rows: number; placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <textarea id={id} rows={rows} className="input" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
