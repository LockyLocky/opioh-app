// Sample rows for the add-on features (reminders, daily reports, pay apps,
// job cost, lien waivers). Used by the in-memory demo and by `npm run seed`.
//
// Values like "@t:4" point at the 5th seed ticket, "@p:0" at the first project,
// "@l:1" at the second labor rate, and "@daily_reports:r1" at the add-on row
// whose _key is "r1". They are swapped for real ids when the rows are saved.

import { TABLES, type TableName } from "./db/repo.ts";
import type { SeedData } from "./seed-data.ts";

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
        crew.push({ report_id: `@daily_reports:${key}`, position: i, labor_rate_id: `@l:${rate}`, classification: s.laborRates[rate].name, workers: people, hours, ot_hours: ot, names: "" });
      });
    }
  }
  seed.daily_reports = reports;
  seed.daily_report_crew = crew;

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
