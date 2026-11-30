import type { TicketSummary } from "@/lib/types";

// Which change orders the export page and the download include. Shared so the
// file always matches what the page shows.
export type ExportFilter = { stage: "approved" | "billed" | "both"; fresh: boolean; project: string; from: string; to: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function readFilter(sp: Record<string, string | undefined>): ExportFilter {
  const stage = sp.stage === "billed" || sp.stage === "both" ? sp.stage : "approved";
  return {
    stage,
    fresh: sp.fresh !== "0",
    project: (sp.project ?? "").slice(0, 64),
    from: DATE.test(sp.from ?? "") ? sp.from! : "",
    to: DATE.test(sp.to ?? "") ? sp.to! : "",
  };
}

export function applyFilter(tickets: TicketSummary[], f: ExportFilter) {
  return tickets
    .filter((t) => (f.stage === "both" ? t.status === "approved" || t.status === "billed" : t.status === f.stage))
    .filter((t) => !f.fresh || !t.exported_at)
    .filter((t) => !f.project || t.project_id === f.project)
    .filter((t) => {
      const d = (t.approved_at ?? "").slice(0, 10);
      return (!f.from || d >= f.from) && (!f.to || d <= f.to);
    })
    .sort((a, b) => (a.co_number ?? 0) - (b.co_number ?? 0));
}

export const filterQuery = (f: ExportFilter) =>
  new URLSearchParams({ stage: f.stage, fresh: f.fresh ? "1" : "0", ...(f.project && { project: f.project }), ...(f.from && { from: f.from }), ...(f.to && { to: f.to }) });
