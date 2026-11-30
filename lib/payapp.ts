// Pay application math, laid out like the familiar G702 (summary) and G703
// (continuation sheet). Pure: every number is worked out from the schedule of
// values and the amounts entered on each application, so nothing drifts.

import { round2 } from "./pricing.ts";

export type SovLine = {
  id: string;
  project_id?: string;
  position: number;
  item_no: string;
  description: string;
  scheduled_value: number;
  ticket_id: string | null; // set for an approved change order folded into the schedule
};

export type PayAppStatus = "draft" | "submitted" | "paid";

export type PayApp = {
  id: string;
  project_id: string;
  number: number;
  period_to: string; // YYYY-MM-DD
  application_date: string;
  status: PayAppStatus;
  retainage_pct: number;
  notes: string;
  submitted_at: string | null;
  paid_at: string | null;
  amount_paid: number | null;
};

export type PayAppLine = { id: string; pay_app_id: string; sov_line_id: string; this_period: number; stored: number };

export type ComputedLine = {
  sov: SovLine;
  scheduled: number; // C
  previous: number; // D: work completed on earlier applications
  thisPeriod: number; // E
  stored: number; // F: materials presently stored, not in D or E
  completed: number; // G = D + E + F
  pct: number; // G / C
  balance: number; // H = C - G
  retainage: number; // I
};

export type ComputedApp = {
  app: PayApp;
  lines: ComputedLine[];
  originalContract: number; // 1
  changeOrders: number; // 2
  contractToDate: number; // 3
  completedToDate: number; // 4
  retainageOnWork: number; // 5a
  retainageOnStored: number; // 5b
  retainage: number; // 5
  earnedLessRetainage: number; // 6
  previousCertificates: number; // 7
  currentDue: number; // 8
  balanceToFinish: number; // 9 (including retainage)
  coPrevious: number; // change orders approved in earlier applications
  coThisPeriod: number; // change orders added on this application
};

const sum = <T>(xs: T[], f: (x: T) => number) => round2(xs.reduce((s, x) => s + (f(x) || 0), 0));

// Works out every application on a project, oldest first.
export function computeProject(
  contractAmount: number, sov: SovLine[], apps: PayApp[], lines: PayAppLine[],
): ComputedApp[] {
  const sorted = [...apps].sort((a, b) => a.number - b.number);
  const sovSorted = [...sov].sort((a, b) => a.position - b.position);
  const done = new Map<string, number>(); // work completed so far, per schedule line
  const firstApp = new Map<string, number>(); // the application a change order first appeared on
  const out: ComputedApp[] = [];
  let prevEarned = 0;

  for (const app of sorted) {
    const mine = lines.filter((l) => l.pay_app_id === app.id);
    const included = sovSorted.filter((s) => mine.some((l) => l.sov_line_id === s.id) || (done.get(s.id) ?? 0) !== 0);
    const pct = (app.retainage_pct || 0) / 100;
    const cl: ComputedLine[] = included.map((s) => {
      const l = mine.find((x) => x.sov_line_id === s.id);
      const previous = round2(done.get(s.id) ?? 0);
      const thisPeriod = round2(l?.this_period ?? 0);
      const stored = round2(l?.stored ?? 0);
      const completed = round2(previous + thisPeriod + stored);
      return {
        sov: s, scheduled: s.scheduled_value, previous, thisPeriod, stored, completed,
        pct: s.scheduled_value ? completed / s.scheduled_value : 0,
        balance: round2(s.scheduled_value - completed),
        retainage: round2((previous + thisPeriod) * pct + stored * pct),
      };
    });
    for (const s of included) if (s.ticket_id && !firstApp.has(s.id)) firstApp.set(s.id, app.number);

    const coLines = included.filter((s) => s.ticket_id);
    const changeOrders = sum(coLines, (s) => s.scheduled_value);
    const completedToDate = sum(cl, (l) => l.completed);
    const retainageOnWork = round2(sum(cl, (l) => l.previous + l.thisPeriod) * pct);
    const retainageOnStored = round2(sum(cl, (l) => l.stored) * pct);
    const retainage = round2(retainageOnWork + retainageOnStored);
    const earned = round2(completedToDate - retainage);
    const contractToDate = round2(contractAmount + changeOrders);
    out.push({
      app, lines: cl,
      originalContract: round2(contractAmount), changeOrders, contractToDate, completedToDate,
      retainageOnWork, retainageOnStored, retainage,
      earnedLessRetainage: earned,
      previousCertificates: prevEarned,
      currentDue: round2(earned - prevEarned),
      balanceToFinish: round2(contractToDate - earned),
      coPrevious: sum(coLines.filter((s) => firstApp.get(s.id)! < app.number), (s) => s.scheduled_value),
      coThisPeriod: sum(coLines.filter((s) => firstApp.get(s.id) === app.number), (s) => s.scheduled_value),
    });

    for (const l of cl) done.set(l.sov.id, round2(l.previous + l.thisPeriod));
    prevEarned = earned;
  }
  return out;
}

// For a new application: which approved change orders still need a schedule line.
export function changeOrdersToFold<T extends { id: string; status: string; project_id: string }>(tickets: T[], sov: SovLine[], projectId: string): T[] {
  const folded = new Set(sov.map((s) => s.ticket_id).filter(Boolean));
  return tickets.filter((t) => t.project_id === projectId && (t.status === "approved" || t.status === "billed") && !folded.has(t.id));
}

// Last day of the month for a date, as YYYY-MM-DD.
export function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
