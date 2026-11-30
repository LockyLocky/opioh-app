"use client";

import { useActionState, useState } from "react";
import { saveScheduleAction } from "@/app/(app)/pay-apps/actions";
import { money } from "@/lib/format";
import type { SovLine } from "@/lib/payapp";

type Row = { id?: string; item_no: string; description: string; scheduled_value: string };

// The schedule of values: the contract broken into billable lines.
export function ScheduleEditor({ projectId, lines, contractAmount }: { projectId: string; lines: SovLine[]; contractAmount: number }) {
  const [state, action, pending] = useActionState(saveScheduleAction, {});
  const base = lines.filter((l) => !l.ticket_id);
  const cos = lines.filter((l) => l.ticket_id);
  const [rows, setRows] = useState<Row[]>(base.length ? base.map((l) => ({ id: l.id, item_no: l.item_no, description: l.description, scheduled_value: String(l.scheduled_value) })) : [{ item_no: "1", description: "", scheduled_value: "" }]);
  const total = rows.reduce((s, r) => s + (Number(r.scheduled_value) || 0), 0);
  const diff = Math.round((contractAmount - total) * 100) / 100;
  const upd = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="payload" value={JSON.stringify(rows.map((r) => ({ ...r, scheduled_value: Number(r.scheduled_value) || 0 })))} />
      <div className="hidden gap-2 sm:flex">
        <span className="label mb-0 w-16">Item</span><span className="label mb-0 flex-1">Description of work</span><span className="label mb-0 w-36 text-right">Scheduled value</span><span className="w-11" />
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap gap-2 sm:flex-nowrap">
          <input aria-label="Item number" className="input w-16" value={r.item_no} onChange={(e) => upd(i, { item_no: e.target.value })} />
          <input aria-label="Description" className="input min-w-0 flex-1" placeholder="e.g. Branch rough-in, level 2" value={r.description} onChange={(e) => upd(i, { description: e.target.value })} />
          <input aria-label="Scheduled value" className="input w-36 text-right tabular-nums" inputMode="decimal" value={r.scheduled_value} onChange={(e) => upd(i, { scheduled_value: e.target.value.replace(/[^0-9.]/g, "") })} />
          <button type="button" aria-label="Remove line" className="btn-secondary w-11 px-0 text-muted" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="btn-secondary w-full border-dashed" onClick={() => setRows((rs) => [...rs, { item_no: String(rs.length + 1), description: "", scheduled_value: "" }])}>+ Add line</button>
      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-sm">
        <span className="text-muted">Base contract lines</span>
        <span className="font-bold tabular-nums">{money(total)}</span>
      </div>
      {contractAmount > 0 && diff !== 0 && (
        <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">These lines {diff > 0 ? "fall short of" : "go over"} the contract amount ({money(contractAmount)}) by {money(Math.abs(diff))}.</p>
      )}
      {cos.length > 0 && (
        <div className="rounded-lg bg-paper p-3 text-sm">
          <p className="mb-1 font-semibold">Approved change orders on the schedule</p>
          {cos.map((c) => <p key={c.id} className="flex justify-between gap-2 text-muted"><span>{c.item_no} {c.description.replace(/^Change order: /, "")}</span><span className="tabular-nums">{money(c.scheduled_value)}</span></p>)}
          <p className="mt-1 text-xs text-muted">Added automatically when a pay application is started.</p>
        </div>
      )}
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state.ok && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{state.ok}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving..." : "Save schedule of values"}</button>
    </form>
  );
}
