import { STAGE_LABEL } from "@/lib/stages";
import type { Status } from "@/lib/types";

const COLORS: Record<Status, string> = {
  draft: "bg-gray-100 text-gray-700",
  signed: "bg-sky-50 text-sky-800",
  submitted: "bg-amber-50 text-amber-800",
  approved: "bg-violet-50 text-violet-800",
  billed: "bg-brand-soft text-brand-dark",
};

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge ${COLORS[status]}`}>{STAGE_LABEL[status]}</span>;
}
