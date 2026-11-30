import type { Deadline } from "@/lib/lien";
import { STATUS_TEXT, type LienWaiver } from "@/lib/lien-store";

export function DeadlineBadge({ d }: { d: Deadline }) {
  const [text, style] = {
    done: ["Done", "bg-brand-soft text-brand-dark"],
    na: ["Not needed", "bg-gray-100 text-gray-600"],
    unknown: ["Needs a date", "bg-gray-100 text-gray-700"],
    ok: [`${d.daysLeft} days left`, "bg-brand-soft text-brand-dark"],
    soon: [d.daysLeft === 0 ? "Due today" : `${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"} left`, "bg-warn-soft text-warn"],
    overdue: [`${-(d.daysLeft ?? 0)} day${d.daysLeft === -1 ? "" : "s"} late`, "bg-bad-soft text-bad"],
  }[d.state];
  return <span className={`badge whitespace-nowrap ${style}`}>{text}</span>;
}

export function WaiverBadge({ w }: { w: Pick<LienWaiver, "direction" | "status"> }) {
  const [text, style] = STATUS_TEXT[w.direction][w.status];
  return <span className={`badge whitespace-nowrap ${style}`}>{text}</span>;
}

export function NotLegalAdvice() {
  return (
    <p className="text-xs text-muted">
      The four waiver forms are Nevada&apos;s statutory forms (NRS 108.2457), word for word; Nevada only enforces waivers in these forms.
      The deadlines are a reminder tool worked out from the dates you enter, not legal advice. Lien rules have exceptions, so check
      dates with a construction attorney before you rely on them, especially before recording a lien.
    </p>
  );
}
