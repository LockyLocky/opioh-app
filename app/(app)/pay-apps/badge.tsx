import type { PayAppStatus } from "@/lib/payapp";

const STYLE: Record<PayAppStatus, [string, string]> = {
  draft: ["Draft", "bg-gray-100 text-gray-700"],
  submitted: ["Submitted", "bg-amber-50 text-amber-800"],
  paid: ["Paid", "bg-brand-soft text-brand-dark"],
};

export function PayAppBadge({ status }: { status: PayAppStatus }) {
  return <span className={`badge ${STYLE[status][1]}`}>{STYLE[status][0]}</span>;
}
