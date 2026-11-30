import type { Status, TicketSummary } from "./types.ts";

export const STAGE_LABEL: Record<Status, string> = {
  draft: "Not signed yet",
  signed: "Signed",
  submitted: "Submitted",
  approved: "Approved",
  billed: "Billed",
};

export const STAGE_HELP: Record<Status, string> = {
  draft: "Ticket started, waiting on the GC's signature",
  signed: "GC signed the ticket. Price it and send the change order",
  submitted: "Change order sent, waiting on GC approval",
  approved: "GC approved. Add it to the next pay application",
  billed: "Included in a pay application",
};

// When a ticket entered its current stage.
export function stageEnteredAt(t: TicketSummary): string {
  return (
    { draft: t.created_at, signed: t.signed_at, submitted: t.submitted_at, approved: t.approved_at, billed: t.billed_at }[t.status] ??
    t.created_at
  );
}

// Days in a stage before we call it stuck.
export const STALE_DAYS: Partial<Record<Status, number>> = { draft: 2, signed: 3, submitted: 14, approved: 30 };

export const NEXT_STEP: Partial<Record<Status, { to: Status; label: string }>> = {
  signed: { to: "submitted", label: "Mark as sent to GC" },
  submitted: { to: "approved", label: "Mark as approved by GC" },
  approved: { to: "billed", label: "Mark as billed" },
};

export const PREV_STATUS: Partial<Record<Status, Status>> = { signed: "draft", submitted: "signed", approved: "submitted", billed: "approved" };
