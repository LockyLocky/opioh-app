export const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const moneyShort = (n: number) =>
  n >= 10000 ? "$" + Math.round(n / 1000).toLocaleString("en-US") + "k" : money(n).replace(/\.00$/, "");

export const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function shortDate(iso: string | null) {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(iso + "T12:00:00") : new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function daysSince(iso: string | null, now = Date.now()) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

export const ticketNo = (n: number) => `T-${n}`;
export const coNo = (n: number | null) => (n === null ? "" : `CO-${String(n).padStart(3, "0")}`);

// The current time, for "days waiting" math on the server.
export const nowMs = () => Date.now();
