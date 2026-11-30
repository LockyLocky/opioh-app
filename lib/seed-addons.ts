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
