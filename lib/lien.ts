// Nevada mechanic's lien deadlines for a subcontractor (NRS chapter 108).
// Pure date math, so it can be tested. This is a reminder tool, not legal
// advice: every screen that shows these says to confirm dates with an attorney.

export type LienInfo = {
  id: string;
  project_id: string;
  owner_name: string;
  owner_address: string;
  apn: string; // assessor's parcel number, needed on a notice of lien
  residential: boolean; // single- or multi-family residential work needs a 15-day notice of intent
  direct_with_owner: boolean; // contract directly with the owner = no notice of right to lien needed
  first_furnished: string | null; // first day you delivered material or did work
  last_furnished: string | null; // last day you delivered material or did work
  completion_date: string | null; // completion of the whole work of improvement, if known
  noc_recorded: string | null; // owner recorded a notice of completion
  nrl_delivered: string | null; // you delivered your notice of right to lien
  lien_recorded: string | null; // you recorded a notice of lien
  paid_in_full: boolean; // nothing left to lien for
};

export type DeadlineState = "done" | "ok" | "soon" | "overdue" | "unknown" | "na";

export type Deadline = {
  key: "nrl" | "intent" | "lien" | "enforce";
  title: string;
  due: string | null;
  state: DeadlineState;
  daysLeft: number | null;
  detail: string;
  statute: string;
};

const DAY = 86_400_000;
export const addDays = (iso: string, d: number) => {
  const t = new Date(iso + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
export const addMonths = (iso: string, m: number) => {
  const [y, mo, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo - 1 + m, Math.min(d, last))).toISOString().slice(0, 10);
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / DAY);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
const maxDate = (...ds: (string | null)[]) => ds.filter((d): d is string => !!d).sort().pop() ?? null;

function state(due: string | null, today: string, done: boolean, soonDays: number): Pick<Deadline, "state" | "daysLeft"> {
  if (done) return { state: "done", daysLeft: null };
  if (!due) return { state: "unknown", daysLeft: null };
  const left = daysBetween(today, due);
  return { state: left < 0 ? "overdue" : left <= soonDays ? "soon" : "ok", daysLeft: left };
}

export function lienDeadlines(l: LienInfo, today: string): Deadline[] {
  const out: Deadline[] = [];

  // Notice of right to lien: protects work from 31 days before it's delivered onward.
  if (l.direct_with_owner) {
    out.push({ key: "nrl", title: "Notice of right to lien", due: null, state: "na", daysLeft: null, statute: "NRS 108.245(5)", detail: "Not needed: you contract directly with the owner." });
  } else {
    const due = l.first_furnished ? addDays(l.first_furnished, 31) : null;
    const isLate = !l.nrl_delivered && !!due && due < today;
    const covered = l.nrl_delivered ? addDays(l.nrl_delivered, -31) : null;
    const late = !!(l.nrl_delivered && l.first_furnished && covered! > l.first_furnished);
    out.push({
      key: "nrl", title: "Notice of right to lien", due, ...state(due, today, !!l.nrl_delivered, 14), statute: "NRS 108.245",
      detail: l.nrl_delivered
        ? `Delivered ${nice(l.nrl_delivered)}. Covers work from ${nice(covered!)} on${late ? ", so work before that date isn't lienable." : "."}`
        : isLate
          ? "Late, but send it now: it still covers work from 31 days before you deliver it. Deliver to the owner in person or by certified mail, with a copy to the GC."
          : "Deliver to the owner in person or by certified mail, with a copy to the GC. It covers work from 31 days before you deliver it, so send it within 31 days of starting.",
    });
  }

  if (l.paid_in_full && !l.lien_recorded) {
    out.push({ key: "lien", title: "Record a notice of lien (if unpaid)", due: null, state: "na", daysLeft: null, statute: "NRS 108.226(1)", detail: "Not needed: marked as paid in full." });
    return out;
  }

  // Notice of lien: 90 days after the latest of completion / your last work, or 40 days after a recorded notice of completion.
  const latest = maxDate(l.completion_date, l.last_furnished);
  const ninety = latest ? addDays(latest, 90) : null;
  const forty = l.noc_recorded ? addDays(l.noc_recorded, 40) : null;
  const lienDue = [ninety, forty].filter((d): d is string => !!d).sort()[0] ?? null;
  // On residential work a 15-day notice of intent must be served before recording.
  if (l.residential) {
    const due = lienDue ? addDays(lienDue, -15) : null;
    out.push({
      key: "intent", title: "15-day notice of intent to lien", due, ...state(due, today, !!l.lien_recorded, 14), statute: "NRS 108.226(6)",
      detail: "Residential jobs only. Serve the owner and GC at least 15 days before recording a lien (serving it adds 15 days to the recording deadline).",
    });
  }
  out.push({
    key: "lien", title: "Record a notice of lien (if unpaid)", due: lienDue, ...state(lienDue, today, !!l.lien_recorded, 21), statute: "NRS 108.226(1)",
    detail: l.lien_recorded
      ? `Recorded ${nice(l.lien_recorded)}.`
      : forty && forty === lienDue
        ? "40 days after the owner's notice of completion was recorded."
        : latest ? `90 days after ${latest === l.completion_date ? "completion of the work of improvement" : "your last day of work or delivery"}.` : "Enter your last day of work to see this date.",
  });

  // Foreclose within 6 months of recording.
  if (l.lien_recorded) {
    const due = addMonths(l.lien_recorded, 6);
    out.push({ key: "enforce", title: "File suit to enforce the lien", due, ...state(due, today, false, 30), statute: "NRS 108.233", detail: "A recorded lien expires 6 months after recording unless a lawsuit is filed or the time is extended in writing." });
  }
  return out;
}

// The most urgent open deadline on a job, for list views.
export function nextDeadline(ds: Deadline[]): Deadline | null {
  const open = ds.filter((d) => d.state === "overdue" || d.state === "soon" || d.state === "ok");
  return open.sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999))[0] ?? null;
}
