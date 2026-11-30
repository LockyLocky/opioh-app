// The getting-started checklist. Each step is ticked from the company's own
// data (or, for the PDF, a mark saved when it's downloaded), so it can't drift
// out of date. Pure, so it's tested.

export type OnboardingFacts = {
  companyDetails: boolean; // address or phone or license number filled in
  laborRates: number;
  materials: number;
  projects: number;
  contracts: number; // original contracts accepted by a GC
  foremen: number;
  tickets: number;
  signed: number;
  submitted: number;
  approved: number;
  exported: number;
  remindersOn: boolean;
  dailyReports: number;
  budgets: number;
  payApps: number;
  lienWaivers: number;
  marks: Record<string, string>; // steps ticked by hand
};

export type Step = {
  key: string;
  group: string;
  title: string;
  why: string;
  href: string; // where to do it
  cta: string;
  done: boolean;
};

export const GROUPS = ["Set up your company", "Your first change order", "Get paid faster"] as const;

export function onboardingSteps(f: OnboardingFacts): Step[] {
  const [setup, first, paid] = GROUPS;
  return [
    { key: "company", group: setup, title: "Add your company details and markups", why: "Your name, address and license number go on every change order, and your markups price every ticket.", href: "/settings", cta: "Open settings", done: f.companyDetails },
    { key: "pricebook", group: setup, title: "Load your price book", why: "Add at least one labor rate and one material. Tickets are priced from these automatically.", href: "/settings/rates", cta: "Open price book", done: f.laborRates > 0 && f.materials > 0 },
    { key: "project", group: setup, title: "Add a job", why: "Each job has its GC and the GC contact who gets the change orders.", href: "/projects", cta: "Add a job", done: f.projects > 0 },
    { key: "contract", group: setup, title: "Build an original contract and send it to the GC", why: "Scope, inclusions and exclusions, a price from your estimate, schedule of values and retainage. The GC signs online, and the job is set up for pay apps and job cost.", href: "/contracts", cta: "Open contracts", done: f.contracts > 0 },
    { key: "team", group: setup, title: "Add a foreman", why: "Foremen log tickets on their phone and never see your prices.", href: "/settings/team", cta: "Add a foreman", done: f.foremen > 0 },
    { key: "ticket", group: first, title: "Log a T&M ticket", why: "Crew hours, materials and equipment for extra work. Takes about a minute on a phone.", href: "/tickets/new", cta: "New ticket", done: f.tickets > 0 },
    { key: "sign", group: first, title: "Get the GC's signature on screen", why: "Open the ticket and tap Get signature. The super signs on your phone; they see quantities, not dollars.", href: "/tickets", cta: "Open tickets", done: f.signed > 0 },
    { key: "pdf", group: first, title: "Download the change order PDF", why: "One click turns the signed ticket into a priced change order with your markup and the signature.", href: "/tickets", cta: "Open a signed ticket", done: Boolean(f.marks.pdf) },
    { key: "submit", group: first, title: "Send it to the GC and mark it Submitted", why: "The board then counts the days it sits with the GC and turns it red when it's late.", href: "/board", cta: "Open the board", done: f.submitted > 0 },
    { key: "followups", group: first, title: "Turn on automatic GC follow-ups", why: "Polite reminder emails go out on your schedule until the GC approves.", href: "/settings", cta: "Turn on follow-ups", done: f.remindersOn },
    { key: "approved", group: paid, title: "Mark a change order Approved", why: "When the signed change order comes back, approved work is ready to bill.", href: "/board", cta: "Open the board", done: f.approved > 0 },
    { key: "export", group: paid, title: "Export approved change orders to accounting", why: "A file for QuickBooks, Sage or Foundation, so nobody types them in twice.", href: "/export", cta: "Open export", done: f.exported > 0 },
    { key: "report", group: paid, title: "File a daily report", why: "Crew, hours, weather, delays and photos, as a clean PDF per day.", href: "/reports/new", cta: "New daily report", done: f.dailyReports > 0 },
    { key: "budget", group: paid, title: "Set a job budget", why: "See cost to date against the estimate, with a projected final cost.", href: "/job-cost", cta: "Open job cost", done: f.budgets > 0 },
    { key: "payapp", group: paid, title: "Start a pay application", why: "G702 / G703 billing with approved change orders added in and retainage tracked.", href: "/pay-apps", cta: "Open pay apps", done: f.payApps > 0 },
    { key: "waiver", group: paid, title: "Create a lien waiver", why: "Nevada's statutory forms, filled in from your pay apps, with each job's lien deadlines.", href: "/lien-waivers", cta: "Open lien waivers", done: f.lienWaivers > 0 },
  ];
}

export function progress(steps: Step[]) {
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, next: steps.find((s) => !s.done) ?? null, pct: steps.length ? Math.round((done / steps.length) * 100) : 0 };
}
