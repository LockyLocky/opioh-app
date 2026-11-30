import { buildSeedData } from "../seed-data.ts";
import { priceTicket } from "../pricing.ts";
import { statusTimestamps } from "./status.ts";
import { DEMO_SIGNATURE } from "../demo-signature.ts";
import { TABLES, type CatalogItem, type Repo, type Row, type TableName, type Where } from "./repo.ts";
import { buildAddonSeed, resolveAddonSeed } from "../seed-addons.ts";
import type { CatalogKind, Company, Member, Photo, Project, SessionInfo, Ticket, TicketInput } from "../types.ts";

// In-memory demo store. Lives as long as the server process does, so on
// Vercel it resets now and then. Good for clicking around, not for real work.

type StoredTicket = Omit<Ticket, "project" | "project_name" | "gc_name" | "photos"> & { photos: Photo[] };
type Store = {
  company: Company;
  catalog: { labor: CatalogItem["labor"][]; material: CatalogItem["material"][]; equipment: CatalogItem["equipment"][] };
  projects: Project[];
  tickets: StoredTicket[];
  members: Member[];
  tables: Record<TableName, Row[]>;
  files: Map<string, { bytes: Uint8Array; type: string }>;
};

const g = globalThis as unknown as { __opiohDemo?: Store };
const id = () => crypto.randomUUID();

export const DEMO_USER = { userId: "demo-user", email: "demo@opioh.com", fullName: "Mike Alvarez" };

function build(): Store {
  const s = buildSeedData();
  const company: Company = { id: "demo-company", ...s.company };
  const labor = s.laborRates.map((r) => ({ id: id(), ...r }));
  const material = s.materials.map((r) => ({ id: id(), ...r }));
  const equipment = s.equipment.map((r) => ({ id: id(), ...r }));
  const projects = s.projects.map((p) => ({ id: id(), ...p }));
  const ref = (x: string | null) => {
    if (!x) return null;
    const n = Number(x.slice(1));
    return ({ l: labor, m: material, e: equipment, p: projects } as Record<string, { id: string }[]>)[x[0]][n].id;
  };
  const markups = {
    labor_markup_pct: company.labor_markup_pct, material_markup_pct: company.material_markup_pct,
    equipment_markup_pct: company.equipment_markup_pct, material_tax_pct: company.material_tax_pct,
  };
  const tickets: StoredTicket[] = s.tickets.map((t) => {
    const lines = {
      labor: t.labor.map((l) => ({ ...l, labor_rate_id: ref(l.labor_rate_id) })),
      materials: t.materials.map((l) => ({ ...l, material_id: ref(l.material_id) })),
      equipment: t.equipment.map((l) => ({ ...l, equipment_id: ref(l.equipment_id) })),
    };
    const p = priceTicket(lines, markups);
    return {
      ...t, ...lines, ...markups, id: id(), project_id: ref(t.project_id)!,
      total: p.total, needs_pricing: p.needsPricing,
      gc_signature: t.gc_signer_name ? DEMO_SIGNATURE : null, photos: [], reminders_paused: false,
      // The two oldest billed change orders already went to QuickBooks.
      exported_at: t.status === "billed" ? t.billed_at : null,
    };
  });
  // Add-on tables (reminders, daily reports, pay apps...). Seed rows point at
  // tickets, projects and each other with "@kind:index" references.
  const tables = Object.fromEntries(TABLES.map((t) => [t, [] as Row[]])) as Record<TableName, Row[]>;
  const baseIds: Record<string, string[]> = {
    t: tickets.map((t) => t.id), p: projects.map((p) => p.id), l: labor.map((l) => l.id),
    m: material.map((m) => m.id), e: equipment.map((e) => e.id),
  };
  resolveAddonSeed(buildAddonSeed(s), baseIds, (table, rows) => {
    const withIds = rows.map((r) => ({ ...r, id: id() }) as Row);
    tables[table].push(...withIds);
    return withIds.map((r) => r.id);
  });
  return {
    company, catalog: { labor, material, equipment }, projects, tickets, tables, files: new Map(),
    members: [
      { user_id: DEMO_USER.userId, email: DEMO_USER.email, full_name: DEMO_USER.fullName, role: "owner" },
      { user_id: id(), email: "luis@example.com", full_name: "Luis Moreno", role: "foreman" },
      { user_id: id(), email: "dana@example.com", full_name: "Dana Whitfield", role: "foreman" },
      { user_id: id(), email: "tom@example.com", full_name: "Tom Reyes", role: "foreman" },
    ],
  };
}

const matches = (r: Row, where: Where) => Object.entries(where).every(([k, v]) => (r[k] ?? null) === v);

function store(): Store {
  if (!g.__opiohDemo) g.__opiohDemo = build();
  return g.__opiohDemo;
}

export function demoSession(): SessionInfo {
  const company = store().company;
  return {
    ...DEMO_USER, role: "owner", company, access: "full",
    billing: { companyId: company.id, companyName: company.name, status: "comp", hasCustomer: false, periodEnd: null, cancelAtPeriodEnd: false, onboarding: {} },
  };
}

// The sample company, for someone who signed up but hasn't subscribed yet.
export function demoCompany(): Company {
  return store().company;
}

export function createDemoRepo(): Repo {
  const s = store();
  const markupsOf = (c: Company) => ({
    labor_markup_pct: c.labor_markup_pct, material_markup_pct: c.material_markup_pct,
    equipment_markup_pct: c.equipment_markup_pct, material_tax_pct: c.material_tax_pct,
  });
  const hydrate = (t: StoredTicket): Ticket => {
    const project = s.projects.find((p) => p.id === t.project_id)!;
    return { ...t, project, project_name: project.name, gc_name: project.gc_name };
  };
  const find = (tid: string) => {
    const t = s.tickets.find((x) => x.id === tid);
    if (!t) throw new Error("Ticket not found");
    return t;
  };
  const reprice = (t: StoredTicket) => {
    const p = priceTicket(t, t);
    t.total = p.total;
    t.needs_pricing = p.needsPricing;
  };

  return {
    assertWritable() {},
    async getCompany() { return s.company; },
    async updateCompany(patch) { Object.assign(s.company, patch); },

    async listCatalog<K extends CatalogKind>(kind: K) {
      return [...(s.catalog[kind] as CatalogItem[K][])].sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveCatalogItem<K extends CatalogKind>(kind: K, item: Partial<CatalogItem[K]>) {
      const list = s.catalog[kind] as CatalogItem[K][];
      const existing = item.id ? list.find((x) => x.id === item.id) : undefined;
      if (existing) Object.assign(existing, item);
      else list.push({ active: true, ...item, id: id() } as CatalogItem[K]);
    },
    async deleteCatalogItem(kind, cid) {
      const list = s.catalog[kind] as { id: string }[];
      const i = list.findIndex((x) => x.id === cid);
      if (i >= 0) list.splice(i, 1);
    },

    async listProjects() { return [...s.projects].sort((a, b) => a.name.localeCompare(b.name)); },
    async saveProject(p) {
      const existing = p.id ? s.projects.find((x) => x.id === p.id) : undefined;
      if (existing) { Object.assign(existing, p); return existing.id; }
      const np: Project = { name: "", number: "", address: "", gc_name: "", gc_contact_name: "", gc_contact_email: "", active: true, ...p, id: id() };
      s.projects.push(np);
      return np.id;
    },

    async listTickets() {
      return s.tickets.map(hydrate).sort((a, b) => b.number - a.number);
    },
    async getTicket(tid) {
      const t = s.tickets.find((x) => x.id === tid);
      return t ? hydrate(t) : null;
    },
    async createTicket(input: TicketInput) {
      const number = Math.max(1000, ...s.tickets.map((t) => t.number)) + 1;
      const t: StoredTicket = {
        ...input, ...markupsOf(s.company), id: id(), number, co_number: null, status: "draft",
        total: 0, needs_pricing: false, created_at: new Date().toISOString(), created_by_name: DEMO_USER.fullName, reminders_paused: false, exported_at: null,
        signed_at: null, submitted_at: null, approved_at: null, billed_at: null,
        gc_signer_name: null, gc_signature: null, photos: [],
      };
      reprice(t);
      s.tickets.push(t);
      return t.id;
    },
    async updateTicket(tid, input) {
      const t = find(tid);
      Object.assign(t, input);
      reprice(t);
    },
    async deleteTicket(tid) {
      s.tickets = s.tickets.filter((t) => t.id !== tid);
    },
    async signTicket(tid, signer, png) {
      const t = find(tid);
      t.gc_signer_name = signer;
      t.gc_signature = png;
      t.status = "signed";
      t.signed_at = new Date().toISOString();
      if (t.co_number === null) t.co_number = Math.max(0, ...s.tickets.map((x) => x.co_number ?? 0)) + 1;
    },
    async setStatus(tid, status) {
      const t = find(tid);
      Object.assign(t, statusTimestamps(status, t, new Date().toISOString()));
      if (status === "draft") { t.gc_signature = null; t.gc_signer_name = null; }
      if (status !== "draft" && t.co_number === null) {
        t.co_number = Math.max(0, ...s.tickets.map((x) => x.co_number ?? 0)) + 1;
      }
      t.status = status;
    },
    async addPhoto(tid, bytes, contentType, caption) {
      const t = find(tid);
      const url = `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
      t.photos.push({ id: id(), url, caption });
    },
    async deletePhoto(tid, pid) {
      const t = find(tid);
      t.photos = t.photos.filter((p) => p.id !== pid);
    },

    async listMembers() { return s.members; },
    async addMember(m) {
      if (s.members.some((x) => x.email.toLowerCase() === m.email.toLowerCase())) throw new Error("That email is already on the team.");
      s.members.push({ user_id: id(), email: m.email, full_name: m.full_name, role: m.role });
    },
    async updateMemberRole(uid, role) {
      const m = s.members.find((x) => x.user_id === uid);
      if (m) m.role = role;
    },

    async setRemindersPaused(tid, paused) { find(tid).reminders_paused = paused; },
    async setExported(ids, at) { for (const t of s.tickets) if (ids.includes(t.id)) t.exported_at = at; },

    async putFile(folder, bytes, type) {
      const path = `demo/${folder}/${id()}`;
      s.files.set(path, { bytes, type });
      return path;
    },
    async fileUrls(paths) {
      return paths.map((p) => {
        const f = s.files.get(p);
        return f ? `data:${f.type};base64,${Buffer.from(f.bytes).toString("base64")}` : "";
      });
    },
    async readFile(path) { return s.files.get(path)?.bytes ?? null; },
    async removeFiles(paths) { for (const p of paths) s.files.delete(p); },

    async list<T extends Row>(table: TableName, where: Where = {}, orderBy?: string) {
      const rows = s.tables[table].filter((r) => matches(r, where)).map((r) => ({ ...r }) as T);
      if (orderBy) {
        const k = orderBy.replace(/^-/, ""), dir = orderBy.startsWith("-") ? -1 : 1;
        rows.sort((a, b) => {
          const x = a[k] as string | number | null, y = b[k] as string | number | null;
          if (x === y) return 0;
          if (x === null || x === undefined) return 1;
          if (y === null || y === undefined) return -1;
          return (x < y ? -1 : 1) * dir;
        });
      }
      return rows;
    },
    async get<T extends Row>(table: TableName, rid: string) {
      const r = s.tables[table].find((x) => x.id === rid);
      return r ? ({ ...r } as T) : null;
    },
    async insert(table, rows) {
      const withIds = rows.map((r) => ({ ...r, id: id() }) as Row);
      s.tables[table].push(...withIds);
      return withIds.map((r) => r.id);
    },
    async update(table, rid, patch) {
      const r = s.tables[table].find((x) => x.id === rid);
      if (r) Object.assign(r, patch, { id: rid });
    },
    async remove(table, rid) {
      s.tables[table] = s.tables[table].filter((x) => x.id !== rid);
    },
    async removeWhere(table, where) {
      s.tables[table] = s.tables[table].filter((x) => !matches(x, where));
    },
  };
}
