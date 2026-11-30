"use client";

import { useActionState, useMemo, useState } from "react";
import { savePayApp } from "@/app/(app)/pay-apps/actions";
import { money } from "@/lib/format";
import type { ComputedLine, PayApp } from "@/lib/payapp";

type Entry = { this_period: string; stored: string; pct: string };
const r2 = (n: number) => Math.round(n * 100) / 100;
const pctOf = (l: ComputedLine, thisPeriod: number) => (l.scheduled ? r2(((l.previous + thisPeriod) / l.scheduled) * 100) : 0);

// Enter work done this period per line, as dollars or as % complete to date.
export function PayAppEditor({ app, lines }: { app: PayApp; lines: ComputedLine[] }) {
  const [state, action, pending] = useActionState(savePayApp, {});
  const [head, setHead] = useState({ period_to: app.period_to, application_date: app.application_date, retainage_pct: String(app.retainage_pct), notes: app.notes });
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(lines.map((l) => [l.sov.id, { this_period: l.thisPeriod ? String(l.thisPeriod) : "", stored: l.stored ? String(l.stored) : "", pct: String(pctOf(l, l.thisPeriod)) }])));
  const set = (id: string, patch: Partial<Entry>) => setEntries((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  const totals = useMemo(() => {
    let work = 0, stored = 0, done = 0, sched = 0;
    for (const l of lines) {
      const e = entries[l.sov.id];
      const tp = Number(e.this_period) || 0, st = Number(e.stored) || 0;
      work += tp; stored += st; done += l.previous + tp + st; sched += l.scheduled;
    }
    const pct = (Number(head.retainage_pct) || 0) / 100;
    const retainage = r2((done - stored) * pct + stored * pct);
    return { work: r2(work), stored: r2(stored), done: r2(done), sched: r2(sched), retainage };
  }, [entries, lines, head.retainage_pct]);

  const payload = {
    ...head, retainage_pct: Number(head.retainage_pct) || 0,
    lines: lines.map((l) => ({ sov_line_id: l.sov.id, this_period: Number(entries[l.sov.id].this_period) || 0, stored: Number(entries[l.sov.id].stored) || 0 })),
  };

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={app.id} />
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <div className="card grid gap-3 p-4 sm:grid-cols-4 sm:p-5">
        <L label="Period to"><input type="date" className="input" value={head.period_to} onChange={(e) => setHead({ ...head, period_to: e.target.value })} /></L>
        <L label="Application date"><input type="date" className="input" value={head.application_date} onChange={(e) => setHead({ ...head, application_date: e.target.value })} /></L>
        <L label="Retainage %"><input className="input tabular-nums" inputMode="decimal" value={head.retainage_pct} onChange={(e) => setHead({ ...head, retainage_pct: e.target.value.replace(/[^0-9.]/g, "") })} /></L>
        <L label="Notes"><input className="input" value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></L>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium">Item</th>
              <th className="px-2 py-2 text-right font-medium">Scheduled</th>
              <th className="px-2 py-2 text-right font-medium">Previous</th>
              <th className="px-2 py-2 text-right font-medium">This period $</th>
              <th className="px-2 py-2 text-right font-medium">% to date</th>
              <th className="px-2 py-2 text-right font-medium">Stored $</th>
              <th className="px-4 py-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const e = entries[l.sov.id];
              const tp = Number(e.this_period) || 0, st = Number(e.stored) || 0;
              const balance = r2(l.scheduled - l.previous - tp - st);
              return (
                <tr key={l.sov.id} className={`border-t border-line/70 ${l.sov.ticket_id ? "bg-violet-50/40" : ""}`}>
                  <td className="px-4 py-1.5"><span className="text-muted">{l.sov.item_no}</span> {l.sov.description}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(l.scheduled)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted">{money(l.previous)}</td>
                  <td className="px-2 py-1.5"><input aria-label="This period" className="input min-h-[36px] w-28 py-1 text-right tabular-nums" inputMode="decimal" value={e.this_period}
                    onChange={(ev) => { const v = ev.target.value.replace(/[^0-9.\-]/g, ""); set(l.sov.id, { this_period: v, pct: String(pctOf(l, Number(v) || 0)) }); }} /></td>
                  <td className="px-2 py-1.5"><input aria-label="Percent complete" className="input min-h-[36px] w-20 py-1 text-right tabular-nums" inputMode="decimal" value={e.pct}
                    onChange={(ev) => { const v = ev.target.value.replace(/[^0-9.]/g, ""); set(l.sov.id, { pct: v, this_period: String(r2(((Number(v) || 0) / 100) * l.scheduled - l.previous)) }); }} /></td>
                  <td className="px-2 py-1.5"><input aria-label="Stored materials" className="input min-h-[36px] w-24 py-1 text-right tabular-nums" inputMode="decimal" value={e.stored}
                    onChange={(ev) => set(l.sov.id, { stored: ev.target.value.replace(/[^0-9.]/g, "") })} /></td>
                  <td className={`px-4 py-1.5 text-right tabular-nums ${balance < 0 ? "font-semibold text-bad" : ""}`}>{money(balance)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line font-semibold">
              <td className="px-4 py-2">Totals</td>
              <td className="px-2 py-2 text-right tabular-nums">{money(totals.sched)}</td>
              <td className="px-2 py-2" />
              <td className="px-2 py-2 text-right tabular-nums">{money(totals.work)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{totals.sched ? r2((totals.done / totals.sched) * 100) : 0}%</td>
              <td className="px-2 py-2 text-right tabular-nums">{money(totals.stored)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{money(r2(totals.sched - totals.done))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-sm text-muted">Completed and stored to date <b className="text-ink">{money(totals.done)}</b> · retainage <b className="text-ink">{money(totals.retainage)}</b>. Save to update the summary.</p>
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state.ok && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{state.ok}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving..." : "Save pay application"}</button>
    </form>
  );
}

const L = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className="label">{label}</span>{children}</label>;
