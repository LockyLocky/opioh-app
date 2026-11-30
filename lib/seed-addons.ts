// Sample rows for the add-on features (reminders, daily reports, pay apps,
// job cost, lien waivers). Used by the in-memory demo and by `npm run seed`.
//
// Values like "@t:4" point at the 5th seed ticket, "@p:0" at the first project,
// "@l:1" at the second labor rate, and "@daily_reports:r1" at the add-on row
// whose _key is "r1". They are swapped for real ids when the rows are saved.

import { TABLES, type TableName } from "./db/repo.ts";
import type { SeedData } from "./seed-data.ts";
import { priceTicket } from "./pricing.ts";
import { computeProject, monthEnd, type PayApp, type PayAppLine, type SovLine } from "./payapp.ts";
import { DEFAULT_PAYMENT_TERMS, DEFAULT_TERMS, contractPrice, scaleSov, type EstimateLine } from "./contracts.ts";
import { DEMO_SIGNATURE } from "./demo-signature.ts";

export type SeedRow = Record<string, unknown> & { _key?: string };
export type AddonSeed = Partial<Record<TableName, SeedRow[]>>;

export function buildAddonSeed(s: SeedData, now = new Date()): AddonSeed {
  const day = 86_400_000;
  const ago = (d: number, hour = 15) => {
    const t = new Date(now.getTime() - d * day);
    t.setHours(hour, 0, 0, 0);
    return t.toISOString();
  };
  const gcEmail = (ticketIndex: number) => s.projects[Number(s.tickets[ticketIndex].project_id.slice(1))].gc_contact_email;

  const seed: AddonSeed = {};

  // GC follow-ups on the three change orders waiting for approval (7-day cadence).
  const reminder = (t: number, daysAgo: number): SeedRow => ({
    ticket_id: `@t:${t}`, sent_at: ago(daysAgo, 8), to_email: gcEmail(t), kind: "auto", status: "sent", detail: "",
  });
  seed.ticket_reminders = [reminder(4, 17), reminder(4, 10), reminder(4, 3), reminder(5, 13), reminder(5, 6), reminder(6, 6)];

  // Daily reports: every weekday for the last six weeks on each job.
  const work: Record<number, string[]> = {
    0: ["Rough-in at exam rooms 301-308: boxes, EMT and pull strings.", "Pulled branch circuits to panel 3LA, made up devices in rooms 309-314.", "Set troffers and occupancy sensors in the east corridor.", "Terminations at panel 3LA, labeled circuits, rough-in walk with GC super.", "Low voltage pathways and backboxes at the nurse station."],
    1: ["Unit 2A-2F feeders pulled from house panel, meter bank prep.", "Rough-in units 3A-3D: boxes, MC homeruns, smoke detector bases.", "Corridor lighting level 3, exit signs and emergency battery packs.", "Trim-out units 2A-2C: devices, plates, fixtures.", "Garage lighting conduit and boxes along gridline C."],
    2: ["Underground for dock door controls, inspection ready.", "Set panel LP-2, pulled feeders from MDP.", "High-bay LED fixtures in aisles 1-6 from the boom lift.", "Rack-mounted receptacles along the north wall, strut and conduit.", "Fire alarm pathway coordination with FA contractor, sleeves at rated walls."],
  };
  const crews: Record<number, [number, number, number][]> = { // [labor rate index, people, hours]
    0: [[0, 1, 8], [1, 3, 8], [2, 2, 8]],
    1: [[0, 1, 8], [1, 2, 8], [2, 1, 8]],
    2: [[0, 1, 8], [1, 4, 8], [2, 2, 8], [3, 1, 8]],
  };
  const authors = ["Luis Moreno", "Dana Whitfield", "Tom Reyes"];
  const weather = ["Clear", "Clear", "Partly cloudy", "Windy", "Overcast", "Clear", "Freezing", "Snow"];
  const reports: SeedRow[] = [];
  const crew: SeedRow[] = [];
  for (let d = 42; d >= 1; d--) {
    const date = new Date(now.getTime() - d * day);
    if (date.getDay() === 0 || date.getDay() === 6) continue;
    for (let pi = 0; pi < 3; pi++) {
      if (pi === 2 && d > 24) continue; // the warehouse job started about 3.5 weeks ago
      const n = d * 3 + pi;
      const key = `r${d}_${pi}`;
      const w = weather[n % weather.length];
      const delay = n % 11 === 0 ? { delays: "Waited on drywall to close up the ceiling grid; crew moved to another area mid-morning.", delay_hours: 3 }
        : n % 13 === 0 ? { delays: "Inspector no-show for rough-in; rescheduled for tomorrow.", delay_hours: 2 } : { delays: "", delay_hours: 0 };
      reports.push({
        _key: key, project_id: `@p:${pi}`, report_date: ago(d).slice(0, 10), weather: w,
        temp_high: w === "Freezing" || w === "Snow" ? 34 : 48 + (n % 9), temp_low: w === "Freezing" || w === "Snow" ? 19 : 27 + (n % 7),
        work_performed: work[pi][n % work[pi].length], ...delay,
        deliveries: n % 4 === 0 ? "Wire and fittings delivered from supplier, checked against packing slip." : "",
        visitors: n % 6 === 0 ? "GC superintendent walk-through; no issues noted." : "",
        safety: n % 5 === 0 ? "Toolbox talk: ladder safety and 3 points of contact." : "Toolbox talk held, no incidents.",
        created_by_name: authors[pi], created_at: ago(d, 16),
      });
      crews[pi].forEach(([rate, people, hours], i) => {
        const ot = d % 7 === 0 && rate === 1 ? 2 : 0;
        const short = rate === 1 && n % 4 === 0 ? 1 : 0; // someone out sick now and then
        crew.push({ report_id: `@daily_reports:${key}`, position: i, labor_rate_id: `@l:${rate}`, classification: s.laborRates[rate].name, workers: people - short, hours, ot_hours: ot, names: "" });
      });
    }
  }
  seed.daily_reports = reports;
  seed.daily_report_crew = crew;

  // Pay applications on the first two jobs. The third is left for you to set up.
  const markups = { labor_markup_pct: s.company.labor_markup_pct, material_markup_pct: s.company.material_markup_pct, equipment_markup_pct: s.company.equipment_markup_pct, material_tax_pct: s.company.material_tax_pct };
  const coTotal = (t: number) => priceTicket(s.tickets[t], markups).total;
  const coName = (t: number) => `CO-${String(s.tickets[t].co_number).padStart(3, "0")}`;
  const monthEndAgo = (months: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - months, 15);
    return monthEnd(d.toISOString().slice(0, 10));
  };
  const minus = (iso: string, days: number) => new Date(new Date(iso + "T12:00:00").getTime() - days * day).toISOString().slice(0, 10);
  type Job = { p: number; amount: number; owner: string; sov: [string, string, number][]; cos: [number, number][]; apps: { months: number; status: string; lines: Record<string, [number, number?]> }[] };
  const jobs: Job[] = [
    {
      p: 0, amount: 248500, owner: "Kestrel Medical Partners LLC",
      sov: [["1", "Mobilization and submittals", 12000], ["2", "Underground and site", 18500], ["3", "Branch rough-in", 86000], ["4", "Feeders and panels", 42000], ["5", "Lighting and controls", 52000], ["6", "Low voltage pathways", 14000], ["7", "Trim and devices", 18000], ["8", "Testing and closeout", 6000]],
      cos: [[0, 2]], // CO-001 first billed on application 2
      apps: [
        { months: 2, status: "paid", lines: { "1": [12000], "2": [18500], "3": [25800], "4": [8000] } },
        { months: 1, status: "submitted", lines: { "3": [34400], "4": [12600], "5": [10400, 9000], "6": [2800], co0: [coTotal(0)] } },
      ],
    },
    {
      p: 1, amount: 412000, owner: "Larkspur Lofts Owner LLC",
      sov: [["1", "Mobilization and submittals", 15000], ["2", "Unit rough-in", 168000], ["3", "Common area and corridors", 64000], ["4", "Feeders and meter bank", 92000], ["5", "Fixtures and trim", 58000], ["6", "Garage", 15000]],
      cos: [[1, 3]],
      apps: [
        { months: 3, status: "paid", lines: { "1": [15000], "2": [42000], "4": [23000] } },
        { months: 2, status: "paid", lines: { "2": [58800], "3": [12800], "4": [27600, 14000] } },
        { months: 1, status: "submitted", lines: { "2": [33600], "3": [19200], "4": [18400], "5": [5800], co1: [coTotal(1)] } },
      ],
    },
  ];
  seed.project_contracts = [];
  seed.sov_lines = [];
  seed.pay_apps = [];
  seed.pay_app_lines = [];
  for (const j of jobs) {
    seed.project_contracts.push({
      project_id: `@p:${j.p}`, contract_amount: j.amount, retainage_pct: 5, contract_date: minus(monthEndAgo(4), 20),
      owner_name: j.owner, owner_address: s.projects[j.p].address, architect: "", billing_contact: s.projects[j.p].gc_contact_name,
      contract_id: `@contracts:c${j.p}`,
    });
    j.sov.forEach(([item, desc, value], i) => seed.sov_lines!.push({ _key: `j${j.p}_${item}`, project_id: `@p:${j.p}`, position: i, item_no: item, description: desc, scheduled_value: value, ticket_id: null }));
    j.cos.forEach(([t], i) => seed.sov_lines!.push({ _key: `j${j.p}_co${t}`, project_id: `@p:${j.p}`, position: j.sov.length + i, item_no: coName(t), description: `Change order: ${s.tickets[t].title}`, scheduled_value: coTotal(t), ticket_id: `@t:${t}` }));
    j.apps.forEach((a, n) => {
      const key = `j${j.p}_a${n + 1}`;
      const end = monthEndAgo(a.months);
      seed.pay_apps!.push({
        _key: key, project_id: `@p:${j.p}`, number: n + 1, period_to: end, application_date: minus(end, 5), status: a.status, retainage_pct: 5, notes: "",
        submitted_at: new Date(minus(end, 4) + "T17:00:00Z").toISOString(), paid_at: a.status === "paid" ? minus(end, -38) : null, amount_paid: null,
      });
      const lineKeys = [...j.sov.map(([item]) => item), ...j.cos.filter(([, first]) => first <= n + 1).map(([t]) => `co${t}`)];
      for (const k of lineKeys) {
        const [thisPeriod, stored] = a.lines[k] ?? [0, 0];
        seed.pay_app_lines!.push({ pay_app_id: `@pay_apps:${key}`, sov_line_id: `@sov_lines:j${j.p}_${k}`, this_period: thisPeriod, stored: stored ?? 0 });
      }
    });
    // Paid applications were paid in full.
    const mySov = seed.sov_lines!.filter((r) => r.project_id === `@p:${j.p}`).map((r) => ({ ...r, id: r._key }) as unknown as SovLine);
    const myApps = seed.pay_apps!.filter((r) => r.project_id === `@p:${j.p}`).map((r) => ({ ...r, id: `@pay_apps:${r._key}` }) as unknown as PayApp);
    const myLines = seed.pay_app_lines!.filter((l) => myApps.some((a) => a.id === l.pay_app_id))
      .map((l) => ({ ...l, sov_line_id: String(l.sov_line_id).replace("@sov_lines:", "") }) as unknown as PayAppLine);
    const computed = computeProject(j.amount, mySov, myApps, myLines);
    for (const x of computed) {
      if (x.app.status === "paid") seed.pay_apps!.find((r) => `@pay_apps:${r._key}` === x.app.id)!.amount_paid = x.currentDue;
    }
    // Lien waivers given to the GC for each pay app: conditional when sent, unconditional once paid.
    // The newest unconditional one is left as a draft to show what's waiting.
    const lastPaid = computed.filter((x) => x.app.status === "paid").pop();
    for (const x of computed) {
      const row = seed.pay_apps!.find((r) => `@pay_apps:${r._key}` === x.app.id)!;
      const base = {
        project_id: `@p:${j.p}`, pay_app_id: x.app.id, direction: "given", claimant: s.company.name, customer: s.projects[j.p].gc_name,
        property_name: s.projects[j.p].name, property_location: s.projects[j.p].address, invoice_ref: `Pay application #${x.app.number}`,
        payment_period: "", disputed_amount: 0, notes: "",
      };
      const sent = String(row.submitted_at).slice(0, 10);
      (seed.lien_waivers ??= []).push({ ...base, waiver_type: "conditional_progress", status: "sent", payment_amount: x.currentDue, waiver_date: sent, status_date: sent, signer_name: "Rita Castillo", signer_title: "President", created_at: row.submitted_at });
      if (x.app.status !== "paid") continue;
      const draft = x === lastPaid;
      const paid = String(row.paid_at);
      seed.lien_waivers.push({
        ...base, waiver_type: "unconditional_progress", status: draft ? "draft" : "sent", payment_amount: x.currentDue,
        waiver_date: draft ? null : minus(paid, -5), status_date: draft ? null : minus(paid, -5), signer_name: draft ? "" : "Rita Castillo", signer_title: draft ? "" : "President",
        notes: draft ? "Sign and send this only after the check has cleared the bank." : "", created_at: new Date(paid + "T18:00:00Z").toISOString(),
      });
    }
  }

  // Original contracts: the two older jobs were accepted (one signed online,
  // one on the GC's own subcontract form), the warehouse proposal is waiting
  // on the GC's signature, and the dental clinic bid is still a draft.
  const LR = (i: number, hours: number): EstimateLine => ({ kind: "labor", ref_id: `@l:${i}`, description: s.laborRates[i].name, quantity: hours, unit: "hr", unit_cost: s.laborRates[i].cost_rate });
  const MAT = (description: string, quantity: number, unit: string, unit_cost: number): EstimateLine => ({ kind: "material", ref_id: null, description, quantity, unit, unit_cost });
  const EQ = (i: number, days: number): EstimateLine => ({ kind: "equipment", ref_id: `@e:${i}`, description: s.equipment[i].name, quantity: days, unit: s.equipment[i].unit, unit_cost: s.equipment[i].rate });
  const OTH = (description: string, amount: number): EstimateLine => ({ kind: "other", ref_id: null, description, quantity: 1, unit: "lot", unit_cost: amount });
  const tax = s.company.material_tax_pct;
  const signer = { sub_signer_name: "Rita Castillo", sub_signer_title: "President" };
  const commonExclusions = [
    "Permit and plan check fees (billed at cost if requested)",
    "Utility company charges, transformers and service work by NV Energy",
    "Trenching, backfill and concrete in hard rock or caliche",
    "Fire alarm, security and audio-visual systems",
    "Patching and painting",
    "Overtime and shift work unless listed above",
    "Bonds (add 1.5% if required)",
  ].join("\n");
  const contractRow = (p: number, o: Record<string, unknown>): SeedRow => ({
    _key: `c${p}`, project_id: `@p:${p}`, title: s.projects[p].name, project_name: s.projects[p].name, project_address: s.projects[p].address,
    gc_name: s.projects[p].gc_name, gc_contact_name: s.projects[p].gc_contact_name, gc_contact_email: s.projects[p].gc_contact_email,
    owner_name: "", owner_address: "", architect: "", inclusions: "", exclusions: commonExclusions, clarifications: "",
    start_date: null, completion_date: null, schedule_notes: "", pricing: "lump_sum", lump_sum: 0, markup_pct: 12, material_tax_pct: tax,
    estimate: [], sov: [], contract_amount: 0, retainage_pct: 5, payment_terms: DEFAULT_PAYMENT_TERMS(5), terms: DEFAULT_TERMS, valid_until: null,
    ...signer, share_token: null, sent_at: null, viewed_at: null, accepted_at: null, declined_at: null, decline_reason: "",
    gc_signer_name: "", gc_signer_title: "", gc_signer_email: "", gc_signature: null, accept_method: null, accept_ip: "", applied_at: null,
    ...o,
  });
  const signedOn = (j: number) => minus(monthEndAgo(4), 22 - j);
  const iso = (d: string, h = 17) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00Z`).toISOString();
  const sovOf = (j: Job) => j.sov.map(([item_no, description, amount]) => ({ item_no, description, amount }));
  const warehouseEstimate = [
    LR(0, 640), LR(1, 2240), LR(2, 960), LR(3, 160),
    MAT("Switchgear, MDP and distribution panels (quote 25-311)", 1, "lot", 48000),
    MAT("High-bay LED fixtures with sensors", 120, "ea", 265),
    MAT("Conduit, wire, boxes and fittings", 1, "lot", 38500),
    MAT("Dock and rack receptacles, devices and plates", 1, "lot", 6400),
    EQ(1, 60), EQ(0, 80), EQ(4, 6),
    OTH("Low voltage pathways (sub quote)", 9500),
  ];
  const warehouse = { pricing: "estimate", lump_sum: 0, markup_pct: 12, estimate: warehouseEstimate };
  const warehousePrice = contractPrice({ ...warehouse, material_tax_pct: tax } as Parameters<typeof contractPrice>[0]);
  const dentalEstimate = [LR(0, 180), LR(1, 620), LR(2, 340), LR(3, 90), MAT("Panels, lighting package and devices", 1, "lot", 41200), MAT("Conduit, wire and fittings", 1, "lot", 14800), EQ(0, 20), OTH("Permit and inspections", 1850)];
  const dentalPrice = contractPrice({ pricing: "estimate", lump_sum: 0, markup_pct: 15, estimate: dentalEstimate, material_tax_pct: tax });
  seed.contracts = [
    contractRow(0, {
      number: 1001, status: "accepted", scope: "Complete electrical for the 3rd floor tenant improvement per plans E0.1-E4.2 dated 6/12 and Addendum 1: power, lighting and controls, branch circuits from new panels 3LA and 3LB, and low voltage pathways.",
      inclusions: "Feeders from existing house panel to new panels 3LA and 3LB\nLighting and occupancy controls per plans\nBranch circuits, devices and plates\nLow voltage pathways: boxes, rings and conduit stubs to ceiling\nTesting, labeling and as-builts",
      owner_name: jobs[0].owner, owner_address: s.projects[0].address, pricing: "lump_sum", lump_sum: jobs[0].amount, contract_amount: jobs[0].amount,
      estimate: [LR(0, 520), LR(1, 1300), LR(2, 780), MAT("Gear, panels and transformer", 1, "lot", 18000), MAT("Lighting package", 1, "lot", 16500), MAT("Conduit, wire and devices", 1, "lot", 9800), EQ(0, 30), OTH("Fire alarm coordination allowance", 3000)],
      sov: sovOf(jobs[0]), start_date: signedOn(0), valid_until: minus(signedOn(0), -30),
      share_token: "sample-p1001", sent_at: iso(minus(signedOn(0), 6)), viewed_at: iso(minus(signedOn(0), 5)), accepted_at: iso(signedOn(0), 21),
      gc_signer_name: s.projects[0].gc_contact_name, gc_signer_title: "Project Manager", gc_signer_email: s.projects[0].gc_contact_email,
      gc_signature: DEMO_SIGNATURE, accept_method: "online", accept_ip: "", applied_at: iso(signedOn(0), 21), created_at: iso(minus(signedOn(0), 9)),
    }),
    contractRow(1, {
      number: 1002, status: "accepted", scope: "Electrical for Phase 2 (units 2A-3H, corridors, common areas and garage) per plans E-series dated 5/30 and the GC's bid package 26-00.",
      inclusions: "Unit rough-in and trim\nCorridor, stair and common area lighting\nFeeders and meter bank\nGarage lighting\nSmoke detector wiring (devices by others)",
      clarifications: "Signed on Tallgrass & Finch's subcontract form; this proposal is Exhibit B to it.",
      owner_name: jobs[1].owner, owner_address: s.projects[1].address, pricing: "lump_sum", lump_sum: jobs[1].amount, contract_amount: jobs[1].amount,
      sov: sovOf(jobs[1]), start_date: signedOn(1), share_token: "sample-p1002", sent_at: iso(minus(signedOn(1), 10)), accepted_at: iso(signedOn(1), 12),
      gc_signer_name: s.projects[1].gc_contact_name, gc_signer_title: "Senior PM", accept_method: "paper", applied_at: iso(signedOn(1), 18), created_at: iso(minus(signedOn(1), 14)),
    }),
    contractRow(2, {
      number: 1003, status: "sent", title: "Bramblewood Logistics Center, Bldg C: base building electrical",
      scope: "Base building electrical for Building C (186,000 sf tilt-up warehouse) per plans E1.0-E6.1 dated 9/18: service and distribution, warehouse high-bay lighting, dock door power, office shell power and lighting, and site lighting bases.",
      inclusions: "Service entrance section and distribution panels\n120 high-bay LED fixtures with occupancy sensors\nPower to 18 dock doors and levelers\nRack receptacles along north and south walls\nOffice shell power and lighting\nLow voltage pathways (sub)",
      clarifications: "Based on one mobilization and a continuous 14-week duration.\nOwner-furnished fixtures, if any, will be installed at our labor rates.",
      schedule_notes: "Approximately 14 weeks on site, starting when the roof deck is complete.", owner_name: "Bramblewood Industrial Partners LLC", owner_address: s.projects[2].address,
      ...warehouse, contract_amount: warehousePrice,
      sov: scaleSov([
        { item_no: "1", description: "Mobilization and submittals", amount: 3 }, { item_no: "2", description: "Underground and site", amount: 10 },
        { item_no: "3", description: "Service and distribution", amount: 24 }, { item_no: "4", description: "Warehouse lighting", amount: 30 },
        { item_no: "5", description: "Dock and rack power", amount: 18 }, { item_no: "6", description: "Office shell", amount: 10 },
        { item_no: "7", description: "Low voltage pathways", amount: 3 }, { item_no: "8", description: "Testing and closeout", amount: 2 },
      ], warehousePrice),
      start_date: ago(2).slice(0, 10), completion_date: minus(ago(2).slice(0, 10), -98), valid_until: minus(ago(4).slice(0, 10), -30),
      share_token: "sample-p1003", sent_at: ago(4, 9), viewed_at: ago(3, 14), created_at: ago(8),
    }),
    contractRow(3, {
      number: 1004, status: "draft", scope: "Complete electrical for the new 6,800 sf dental clinic per plans E0.1-E3.4 dated 11/4.",
      inclusions: "Service and panels\nLighting and controls\nPower to dental equipment (connections only, equipment by owner)\nLow voltage pathways", pricing: "estimate", markup_pct: 15,
      estimate: dentalEstimate, contract_amount: dentalPrice,
      sov: scaleSov([{ item_no: "1", description: "Rough-in", amount: 60 }, { item_no: "2", description: "Gear and feeders", amount: 20 }, { item_no: "3", description: "Trim and closeout", amount: 20 }], dentalPrice),
      valid_until: minus(ago(0).slice(0, 10), -30), created_at: ago(1),
    }),
  ];

  // Job cost: budgets from the estimate and costs logged against each job.
  seed.project_budgets = [
    { project_id: "@p:0", labor_hours: 2600, labor_cost: 160000, material_cost: 46000, equipment_cost: 6000, other_cost: 3000 },
    { project_id: "@p:1", labor_hours: 3600, labor_cost: 230000, material_cost: 90000, equipment_cost: 8000, other_cost: 12000 },
    { project_id: "@p:2", labor_hours: 4000, labor_cost: 260000, material_cost: 120000, equipment_cost: 30000, other_cost: 10000 },
  ];
  const cost = (p: number, daysAgo: number, category: string, description: string, vendor: string, amount: number): SeedRow =>
    ({ project_id: `@p:${p}`, entry_date: ago(daysAgo).slice(0, 10), category, description, vendor, amount, created_at: ago(daysAgo, 17) });
  seed.job_cost_entries = [
    cost(0, 40, "material", "Gear and panels, release 1", "Ironleaf Electrical Supply", 11840),
    cost(0, 31, "material", "Branch rough-in material", "Ironleaf Electrical Supply", 7425.6),
    cost(0, 19, "material", "Lighting package, partial", "Western Lighting Sales", 6980),
    cost(0, 8, "material", "Wire and fittings", "Ironleaf Electrical Supply", 1214.35),
    cost(0, 22, "equipment", "Scissor lift, 4 weeks", "Bluegill Equipment Rental", 2780),
    cost(0, 12, "other", "Fire alarm sub, deposit", "Lanternfly Fire & Life Safety", 1500),
    cost(1, 41, "labor", "Payroll before the daily reports in Opioh", "", 80000),
    cost(1, 38, "material", "Unit rough-in material, floors 2-3", "Ironleaf Electrical Supply", 23110),
    cost(1, 24, "material", "Meter bank and feeders", "Ironleaf Electrical Supply", 19870.4),
    cost(1, 9, "material", "Corridor fixtures", "Western Lighting Sales", 9020),
    cost(1, 30, "equipment", "Trencher, 2 days", "Bluegill Equipment Rental", 640),
    cost(1, 16, "equipment", "Scissor lifts, 6 weeks", "Bluegill Equipment Rental", 3460),
    cost(1, 20, "other", "Low voltage sub, progress", "Silver State Data", 6500),
    cost(2, 23, "material", "Underground and dock controls", "Ironleaf Electrical Supply", 18350),
    cost(2, 17, "material", "High-bay LED fixtures, 120 ea", "Western Lighting Sales", 31800),
    cost(2, 11, "material", "Strut, conduit and fittings", "Ironleaf Electrical Supply", 10862.75),
    cost(2, 15, "equipment", "45 ft boom lift, 3 weeks", "Bluegill Equipment Rental", 6240),
    cost(2, 10, "equipment", "Mini excavator, 4 days", "Bluegill Equipment Rental", 3160),
  ];

  // Lien deadlines for each job, and waivers collected from suppliers and subs.
  seed.project_lien_info = [
    { project_id: "@p:0", owner_name: jobs[0].owner, owner_address: s.projects[0].address, apn: "011-234-05", residential: false, direct_with_owner: false,
      first_furnished: minus(monthEndAgo(4), 18), last_furnished: null, completion_date: null, noc_recorded: null, nrl_delivered: minus(monthEndAgo(4), 12), lien_recorded: null, paid_in_full: false },
    { project_id: "@p:1", owner_name: jobs[1].owner, owner_address: s.projects[1].address, apn: "007-512-19", residential: true, direct_with_owner: false,
      first_furnished: minus(monthEndAgo(4), 15), last_furnished: null, completion_date: null, noc_recorded: null, nrl_delivered: minus(monthEndAgo(4), 3), lien_recorded: null, paid_in_full: false },
    // The warehouse job: notice of right to lien not sent yet, due in about a week.
    { project_id: "@p:2", owner_name: "", owner_address: "", apn: "", residential: false, direct_with_owner: false,
      first_furnished: ago(24).slice(0, 10), last_furnished: null, completion_date: null, noc_recorded: null, nrl_delivered: null, lien_recorded: null, paid_in_full: false },
  ];
  const incoming = (p: number, type: string, status: string, claimant: string, amount: number, ref: string, daysAgo: number): SeedRow => ({
    project_id: `@p:${p}`, pay_app_id: null, direction: "received", waiver_type: type, status, claimant, customer: s.company.name,
    property_name: s.projects[p].name, property_location: s.projects[p].address, invoice_ref: ref, payment_amount: amount,
    payment_period: "", disputed_amount: 0, waiver_date: status === "received" ? ago(daysAgo).slice(0, 10) : null,
    signer_name: "", signer_title: "", notes: "", status_date: status === "received" ? ago(daysAgo).slice(0, 10) : null, created_at: ago(daysAgo + 2),
  });
  (seed.lien_waivers ??= []).push(
    incoming(0, "conditional_progress", "received", "Ironleaf Electrical Supply", 11840, "Invoice 48212", 36),
    incoming(0, "unconditional_progress", "received", "Ironleaf Electrical Supply", 11840, "Invoice 48212", 20),
    incoming(0, "conditional_progress", "draft", "Lanternfly Fire & Life Safety", 1500, "Deposit", 10),
    incoming(1, "unconditional_progress", "received", "Silver State Data", 6500, "Progress billing 2", 14),
  );

  return seed;
}

type Ids = Record<string, string[]>;

function resolveValue(v: unknown, base: Ids, keyed: Map<string, string>): unknown {
  if (typeof v !== "string" || !v.startsWith("@")) return v;
  const [kind, ref] = v.slice(1).split(":");
  const out = base[kind]?.[Number(ref)] ?? keyed.get(`${kind}:${ref}`);
  if (!out) throw new Error(`Seed reference ${v} not found`);
  return out;
}

function prepare(table: TableName, rows: SeedRow[], base: Ids, keyed: Map<string, string>) {
  return rows.map(({ _key, ...r }) => {
    void _key;
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, resolveValue(v, base, keyed)]));
  });
}

function remember(table: TableName, rows: SeedRow[], ids: string[], keyed: Map<string, string>) {
  rows.forEach((r, i) => { if (r._key) keyed.set(`${table}:${r._key}`, ids[i]); });
}

// Saves the rows table by table (parents first), filling in references.
export function resolveAddonSeed(seed: AddonSeed, base: Ids, insert: (table: TableName, rows: Record<string, unknown>[]) => string[]) {
  const keyed = new Map<string, string>();
  for (const table of TABLES) {
    const rows = seed[table];
    if (!rows?.length) continue;
    remember(table, rows, insert(table, prepare(table, rows, base, keyed)), keyed);
  }
}

export async function resolveAddonSeedAsync(seed: AddonSeed, base: Ids, insert: (table: TableName, rows: Record<string, unknown>[]) => Promise<string[]>) {
  const keyed = new Map<string, string>();
  for (const table of TABLES) {
    const rows = seed[table];
    if (!rows?.length) continue;
    remember(table, rows, await insert(table, prepare(table, rows, base, keyed)), keyed);
  }
}
