import type { Status } from "../types.ts";

// Timestamps to set or clear when a ticket moves to a status.
// Moving forward stamps the new stage; moving back clears later stages.
export function statusTimestamps(status: Status, current: { signed_at?: string | null; submitted_at?: string | null; approved_at?: string | null; billed_at?: string | null }, nowIso: string) {
  const order: Status[] = ["draft", "signed", "submitted", "approved", "billed"];
  const fields = { signed: "signed_at", submitted: "submitted_at", approved: "approved_at", billed: "billed_at" } as const;
  const idx = order.indexOf(status);
  const out: Record<string, string | null> = {};
  (Object.keys(fields) as (keyof typeof fields)[]).forEach((s) => {
    const f = fields[s];
    const sIdx = order.indexOf(s);
    if (sIdx <= idx) out[f] = current[f] ?? nowIso;
    else out[f] = null;
  });
  return out;
}
