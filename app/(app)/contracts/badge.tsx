import { STATUS_LABEL, type ContractStatus } from "@/lib/contracts";

export function ContractBadge({ status }: { status: ContractStatus }) {
  return <span className={`badge ${STATUS_LABEL[status][1]}`}>{STATUS_LABEL[status][0]}</span>;
}
