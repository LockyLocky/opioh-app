import type { SupabaseClient } from "@supabase/supabase-js";
import { applyPriceBook, priceTicket, type PriceBook } from "../pricing.ts";
import { statusTimestamps } from "./status.ts";
import { supabaseAdmin } from "../supabase/admin.ts";
import { toBillingStatus, type Billing } from "../billing.ts";
import type { CatalogItem, Repo, Row, TableName, Where } from "./repo.ts";
import type {
  CatalogKind, Company, EquipmentLine, Member, LaborLine, MaterialLine, Project, SessionInfo, Ticket, TicketInput, TicketSummary,
} from "../types.ts";

const TABLE: Record<CatalogKind, string> = { labor: "labor_rates", material: "materials", equipment: "equipment" };
const BUCKET = "ticket-photos";

// Prices are hidden from foremen in the database itself (0003_server_pricing.sql):
// a signed-in user can only read and write the columns below. Price columns are
// read and written on the server with the service key, after the role check here,
// and always filtered to the user's company. Add a new non-price column to the
// list here AND to the grants in a migration, or foremen will get "permission denied".
const COMPANY_COLS = "id, name, address, phone, license_no, co_terms, created_at, reminders_enabled, reminder_first_days, reminder_repeat_days, reminder_max, reminder_reply_to, acct_ar_account, acct_income_account, acct_item_name, acct_terms_days";
const MARKUP_COLS = "labor_markup_pct, material_markup_pct, equipment_markup_pct, material_tax_pct";
const NO_MARKUPS = { labor_markup_pct: 0, material_markup_pct: 0, equipment_markup_pct: 0, material_tax_pct: 0 };
const CATALOG_COLS: Record<CatalogKind, string> = {
  labor: "id, name, active, created_at", material: "id, name, unit, active, created_at", equipment: "id, name, unit, active, created_at",
};
const NO_PRICE: Record<CatalogKind, Record<string, number>> = {
  labor: { reg_rate: 0, ot_rate: 0, dt_rate: 0, cost_rate: 0 }, material: { unit_cost: 0 }, equipment: { rate: 0 },
};
const TICKET_COLS = "id, company_id, project_id, number, co_number, work_date, title, description, gc_reference, status, needs_pricing, gc_signer_name, gc_signature, signed_at, submitted_at, approved_at, billed_at, created_by, created_by_name, created_at, reminders_paused, exported_at";
const LINE_COLS = {
  ticket_labor: "id, ticket_id, company_id, position, labor_rate_id, description, workers, reg_hours, ot_hours, dt_hours",
  ticket_materials: "id, ticket_id, company_id, position, material_id, description, quantity, unit",
  ticket_equipment: "id, ticket_id, company_id, position, equipment_id, description, quantity, unit",
};
const LINE_NO_PRICE = { ticket_labor: { reg_rate: 0, ot_rate: 0, dt_rate: 0 }, ticket_materials: { unit_cost: null }, ticket_equipment: { rate: null } };

// Postgres numeric comes back as a string; turn the known number columns into numbers.
const NUM = new Set([
  "labor_markup_pct", "material_markup_pct", "equipment_markup_pct", "material_tax_pct", "total",
  "reg_rate", "ot_rate", "dt_rate", "unit_cost", "rate", "workers", "reg_hours", "ot_hours", "dt_hours", "quantity",
  // add-on tables
  "amount", "temp_high", "temp_low", "delay_hours", "hours",
  "cost_rate", "labor_hours", "labor_cost", "material_cost", "equipment_cost", "other_cost",
  "contract_amount", "retainage_pct", "scheduled_value", "this_period", "stored", "amount_paid",
  "payment_amount", "disputed_amount",
  "lump_sum", "markup_pct",
]);
function nums<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...row };
  for (const k of Object.keys(out)) if (NUM.has(k) && out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]);
  return out as T;
}

function check<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<T>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyWhere<Q extends { eq: (c: string, v: any) => Q; is: (c: string, v: null) => Q }>(q: Q, where: Where): Q {
  for (const [k, v] of Object.entries(where)) q = v === null ? q.is(k, null) : q.eq(k, v);
  return q;
}

function clean<T>(r: Record<string, unknown>): T {
  const { company_id: _c, ...rest } = r;
  void _c;
  return nums<T>(rest);
}

// Billing columns (0004_billing.sql) are only ever read and written with the service key.
const BILLING_COLS = "billing_status, stripe_customer_id, billing_period_end, billing_cancel_at_period_end, onboarding";
function withoutBilling(c: Company): Company {
  const r = { ...c } as Record<string, unknown>;
  for (const k of BILLING_COLS.split(", ")) delete r[k];
  delete r.stripe_subscription_id;
  return r as Company;
}

export async function loadSupabaseSession(sb: SupabaseClient): Promise<SessionInfo | null> {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: m } = await sb
    .from("company_members")
    .select(`role, full_name, email, companies(${COMPANY_COLS})`)
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!m || !m.companies) return null;
  const c = m.companies as unknown as { id: string; name: string };
  const admin = supabaseAdmin();
  // Markups are price information: owners and admins get them through the server.
  let markups: Record<string, unknown> = NO_MARKUPS;
  if (m.role === "owner" || m.role === "admin") {
    markups = check(await admin.from("companies").select(MARKUP_COLS).eq("id", c.id).single());
  }
  return {
    userId: user.id,
    email: user.email ?? m.email,
    fullName: m.full_name || user.email || "",
    role: m.role,
    company: nums<Company>({ ...(m.companies as unknown as Record<string, unknown>), ...markups }),
    access: "full", // getContext decides the real access from billing
    billing: await loadBilling(admin, c.id, c.name),
  };
}

export function createSupabaseRepo(sb: SupabaseClient, session: SessionInfo): Repo {
  const companyId = session.company.id;
  const isAdmin = session.role === "owner" || session.role === "admin";
  let privClient: SupabaseClient | null = null;
  // Service-key client for price columns. Every query on it filters by company_id.
  const priv = () => (privClient ??= supabaseAdmin());
  const adminOnly = (what: string) => { if (!isAdmin) throw new Error(`Only owners and admins can ${what}.`); };

  const summaryCols =
    "id, number, co_number, project_id, work_date, title, status, needs_pricing, created_at, signed_at, submitted_at, approved_at, billed_at, created_by_name, reminders_paused, exported_at, projects(name, gc_name)";
  const toSummary = (r: Record<string, unknown>): TicketSummary => {
    const p = r.projects as { name: string; gc_name: string } | null;
    const { projects: _p, ...rest } = r;
    void _p;
    const t = nums<TicketSummary>(rest);
    return { ...t, total: t.total ?? 0, project_name: p?.name ?? "", gc_name: p?.gc_name ?? "" };
  };

  // Lines hold prices, so they are written with the service key.
  async function writeLines(ticketId: string, input: TicketInput) {
    const db = priv();
    for (const t of ["ticket_labor", "ticket_materials", "ticket_equipment"]) {
      check(await db.from(t).delete().eq("ticket_id", ticketId).eq("company_id", companyId));
    }
    const base = (i: number) => ({ ticket_id: ticketId, company_id: companyId, position: i });
    if (input.labor.length) check(await db.from("ticket_labor").insert(input.labor.map((l, i) => ({ ...base(i), ...l }))));
    if (input.materials.length) check(await db.from("ticket_materials").insert(input.materials.map((l, i) => ({ ...base(i), ...l }))));
    if (input.equipment.length) check(await db.from("ticket_equipment").insert(input.equipment.map((l, i) => ({ ...base(i), ...l }))));
  }

  async function nextCoNumber() {
    const { data: last } = await sb.from("tickets").select("co_number").eq("company_id", companyId)
      .not("co_number", "is", null).order("co_number", { ascending: false }).limit(1).maybeSingle();
    return ((last?.co_number as number | undefined) ?? 0) + 1;
  }

  async function companyMarkups() {
    return nums<typeof NO_MARKUPS>(check(await priv().from("companies").select(MARKUP_COLS).eq("id", companyId).single()));
  }

  async function priceBook(): Promise<PriceBook> {
    const [labor, material, equipment] = await Promise.all(
      (["labor", "material", "equipment"] as const).map((k) => priv().from(TABLE[k]).select("*").eq("company_id", companyId)),
    );
    return {
      labor: (check(labor) as Record<string, unknown>[]).map((r) => nums(r)),
      material: (check(material) as Record<string, unknown>[]).map((r) => nums(r)),
      equipment: (check(equipment) as Record<string, unknown>[]).map((r) => nums(r)),
    };
  }

  // The lines with prices, read on the server (never sent to a foreman).
  async function pricedLines(ticketId: string) {
    const db = priv();
    const [labor, materials, equipment] = await Promise.all(
      (["ticket_labor", "ticket_materials", "ticket_equipment"] as const).map((t) =>
        db.from(t).select("*").eq("ticket_id", ticketId).eq("company_id", companyId).order("position")),
    );
    return { labor: check(labor) as Record<string, unknown>[], materials: check(materials) as Record<string, unknown>[], equipment: check(equipment) as Record<string, unknown>[] };
  }

  function header(input: TicketInput) {
    return {
      project_id: input.project_id, work_date: input.work_date, title: input.title,
      description: input.description, gc_reference: input.gc_reference,
    };
  }

  return {
    assertWritable() {},
    async getCompany() {
      if (isAdmin) return withoutBilling(nums<Company>(check(await priv().from("companies").select("*").eq("id", companyId).single())));
      return nums<Company>({ ...check(await sb.from("companies").select(COMPANY_COLS).eq("id", companyId).single()), ...NO_MARKUPS });
    },
    async updateCompany(patch) {
      adminOnly("change company settings");
      check(await priv().from("companies").update(patch).eq("id", companyId));
    },

    // Foremen get the price book without prices (names and units, to pick from).
    async listCatalog<K extends CatalogKind>(kind: K) {
      if (isAdmin) {
        const rows = check(await priv().from(TABLE[kind]).select("*").eq("company_id", companyId).order("name"));
        return (rows ?? []).map((r) => nums<CatalogItem[K]>(r));
      }
      const rows = check(await sb.from(TABLE[kind]).select(CATALOG_COLS[kind]).eq("company_id", companyId).order("name"));
      return ((rows ?? []) as unknown as Record<string, unknown>[]).map((r) => nums<CatalogItem[K]>({ ...r, ...NO_PRICE[kind] }));
    },
    async saveCatalogItem(kind, item) {
      adminOnly("change the price book");
      const { id, ...rest } = item as { id?: string };
      if (id) check(await priv().from(TABLE[kind]).update(rest).eq("id", id).eq("company_id", companyId));
      else check(await priv().from(TABLE[kind]).insert({ ...rest, company_id: companyId }));
    },
    async deleteCatalogItem(kind, id) {
      adminOnly("change the price book");
      // Old tickets keep their copied prices, so removing a price-book row is safe.
      check(await priv().from(TABLE[kind]).delete().eq("id", id).eq("company_id", companyId));
    },

    async listProjects() {
      return check(await sb.from("projects").select("*").eq("company_id", companyId).order("name")) as Project[];
    },
    async saveProject(p) {
      const { id, ...rest } = p;
      if (id) {
        check(await sb.from("projects").update(rest).eq("id", id).eq("company_id", companyId));
        return id;
      }
      const row = check(await sb.from("projects").insert({ ...rest, company_id: companyId }).select("id").single());
      return row.id as string;
    },

    async listTickets() {
      const rows = check(await (isAdmin ? priv() : sb).from("tickets").select(isAdmin ? `${summaryCols}, total` : summaryCols)
        .eq("company_id", companyId).order("number", { ascending: false }));
      return (rows ?? []).map((r) => toSummary(r as unknown as Record<string, unknown>));
    },

    async getTicket(id) {
      // Owners and admins: the whole ticket, read on the server. Foremen: everything but prices.
      const { data: found } = isAdmin
        ? await priv().from("tickets").select("*, projects(*)").eq("id", id).eq("company_id", companyId).maybeSingle()
        : await sb.from("tickets").select(`${TICKET_COLS}, projects(*)`).eq("id", id).eq("company_id", companyId).maybeSingle();
      if (!found) return null;
      const r = (isAdmin ? found : { ...found, ...NO_MARKUPS, total: 0 }) as Record<string, unknown>;
      const linesOf = async (t: keyof typeof LINE_COLS) => {
        if (isAdmin) return { data: null };
        const res = await sb.from(t).select(LINE_COLS[t]).eq("ticket_id", id).order("position");
        return { data: ((res.data ?? []) as unknown as Record<string, unknown>[]).map((x) => ({ ...x, ...LINE_NO_PRICE[t] })) };
      };
      const [priced, labor0, materials0, equipment0, photos] = await Promise.all([
        isAdmin ? pricedLines(id) : null,
        linesOf("ticket_labor"), linesOf("ticket_materials"), linesOf("ticket_equipment"),
        sb.from("ticket_photos").select("*").eq("ticket_id", id).order("created_at"),
      ]);
      const labor = priced ? { data: priced.labor } : labor0;
      const materials = priced ? { data: priced.materials } : materials0;
      const equipment = priced ? { data: priced.equipment } : equipment0;
      const photoRows = (photos.data ?? []) as { id: string; storage_path: string; caption: string }[];
      let urls: (string | null)[] = [];
      if (photoRows.length) {
        const { data } = await sb.storage.from(BUCKET).createSignedUrls(photoRows.map((p) => p.storage_path), 3600);
        urls = (data ?? []).map((d) => d.signedUrl);
      }
      const project = r.projects as Project;
      const { projects: _p, ...rest } = r;
      void _p;
      const strip = <T>(rows: Record<string, unknown>[] | null) =>
        (rows ?? []).map(({ id: _i, ticket_id: _t, company_id: _c, position: _o, ...x }) => { void _i; void _t; void _c; void _o; return nums<T>(x); });
      return {
        ...nums<Ticket>(rest),
        project, project_name: project.name, gc_name: project.gc_name,
        labor: strip<LaborLine>(labor.data),
        materials: strip<MaterialLine>(materials.data),
        equipment: strip<EquipmentLine>(equipment.data),
        photos: photoRows.map((p, i) => ({ id: p.id, url: urls[i] ?? "", caption: p.caption })),
      };
    },

    async createTicket(raw) {
      // Priced here on the server: a foreman's prices come from the price book, never from the form.
      const [markups, input] = await Promise.all([
        companyMarkups(),
        isAdmin ? raw : priceBook().then((b) => applyPriceBook(raw, b, null)),
      ]);
      const price = priceTicket(input, markups);
      // Members may create tickets; the database trigger checks the project is this company's.
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: last } = await sb.from("tickets").select("number").eq("company_id", companyId)
          .order("number", { ascending: false }).limit(1).maybeSingle();
        const number = Math.max(1000, last?.number ?? 0) + 1;
        const res = await priv().from("tickets").insert({
          ...header(input), ...markups, company_id: companyId, number,
          total: price.total, needs_pricing: price.needsPricing,
          created_by: session.userId, created_by_name: session.fullName,
        }).select("id").single();
        if (res.error?.code === "23505") continue; // someone took that number a moment ago
        const row = check(res);
        await writeLines(row.id, input);
        return row.id as string;
      }
      throw new Error("Could not save the ticket. Please try again.");
    },

    async updateTicket(id, raw) {
      const db = priv();
      const cur = check(await db.from("tickets").select(MARKUP_COLS).eq("id", id).eq("company_id", companyId).single());
      let input = raw;
      if (!isAdmin) {
        const [book, prev] = await Promise.all([priceBook(), pricedLines(id)]);
        input = applyPriceBook(raw, book, {
          labor: prev.labor.map((x) => nums<LaborLine>(x)), materials: prev.materials.map((x) => nums<MaterialLine>(x)), equipment: prev.equipment.map((x) => nums<EquipmentLine>(x)),
        });
      }
      const price = priceTicket(input, nums(cur));
      await writeLines(id, input);
      check(await db.from("tickets").update({ ...header(input), total: price.total, needs_pricing: price.needsPricing }).eq("id", id).eq("company_id", companyId));
    },

    async deleteTicket(id) {
      const { data: photos } = await sb.from("ticket_photos").select("storage_path").eq("ticket_id", id);
      if (photos?.length) await sb.storage.from(BUCKET).remove(photos.map((p) => p.storage_path));
      check(await sb.from("tickets").delete().eq("id", id).eq("company_id", companyId));
    },

    async signTicket(id, signer, png) {
      const cur = check(await sb.from("tickets").select("co_number").eq("id", id).single());
      check(await sb.from("tickets").update({
        gc_signer_name: signer, gc_signature: png, status: "signed", signed_at: new Date().toISOString(),
        co_number: cur.co_number ?? (await nextCoNumber()),
      }).eq("id", id).eq("company_id", companyId));
    },

    async setStatus(id, status) {
      const cur = check(await sb.from("tickets").select("signed_at, submitted_at, approved_at, billed_at, co_number").eq("id", id).single());
      const patch: Record<string, unknown> = { status, ...statusTimestamps(status, cur, new Date().toISOString()) };
      if (status === "draft") { patch.gc_signature = null; patch.gc_signer_name = null; }
      if (status !== "draft" && cur.co_number === null) patch.co_number = await nextCoNumber();
      check(await sb.from("tickets").update(patch).eq("id", id).eq("company_id", companyId));
    },

    async addPhoto(ticketId, bytes, contentType, caption) {
      const ext = contentType === "image/png" ? "png" : "jpg";
      const path = `${companyId}/${ticketId}/${crypto.randomUUID()}.${ext}`;
      check(await sb.storage.from(BUCKET).upload(path, bytes, { contentType }));
      check(await sb.from("ticket_photos").insert({ ticket_id: ticketId, company_id: companyId, storage_path: path, caption }));
    },
    async deletePhoto(ticketId, photoId) {
      const row = check(await sb.from("ticket_photos").select("storage_path").eq("id", photoId).eq("ticket_id", ticketId).single());
      await sb.storage.from(BUCKET).remove([row.storage_path]);
      check(await sb.from("ticket_photos").delete().eq("id", photoId));
    },

    async listMembers() {
      return check(await sb.from("company_members").select("user_id, email, full_name, role").eq("company_id", companyId).order("full_name")) as Member[];
    },
    async addMember(m) {
      if (session.role === "foreman") throw new Error("Only owners and admins can add people.");
      const admin = supabaseAdmin();
      const { data, error } = await admin.auth.admin.createUser({
        email: m.email, password: m.password, email_confirm: true, user_metadata: { full_name: m.full_name },
      });
      if (error || !data.user) throw new Error(error?.message ?? "Could not create the login.");
      const res = await admin.from("company_members").insert({
        company_id: companyId, user_id: data.user.id, email: m.email, full_name: m.full_name, role: m.role,
      });
      if (res.error) {
        await admin.auth.admin.deleteUser(data.user.id);
        throw new Error(res.error.message);
      }
    },
    async updateMemberRole(userId, role) {
      if (session.role === "foreman") throw new Error("Only owners and admins can change roles.");
      if (userId === session.userId) throw new Error("You can't change your own role.");
      check(await supabaseAdmin().from("company_members").update({ role }).eq("company_id", companyId).eq("user_id", userId));
    },

    async setRemindersPaused(ticketId, paused) {
      check(await sb.from("tickets").update({ reminders_paused: paused }).eq("id", ticketId).eq("company_id", companyId));
    },

    async setExported(ticketIds, at) {
      if (ticketIds.length) check(await sb.from("tickets").update({ exported_at: at }).in("id", ticketIds).eq("company_id", companyId));
    },

    async putFile(folder, bytes, contentType) {
      const ext = contentType === "image/png" ? "png" : contentType === "application/pdf" ? "pdf" : "jpg";
      const path = `${companyId}/${folder.replace(/[^\w\-/]/g, "")}/${crypto.randomUUID()}.${ext}`;
      check(await sb.storage.from(BUCKET).upload(path, bytes, { contentType }));
      return path;
    },
    async fileUrls(paths) {
      if (!paths.length) return [];
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      return paths.map((_, i) => data?.[i]?.signedUrl ?? "");
    },
    async readFile(path) {
      const { data } = await sb.storage.from(BUCKET).download(path);
      return data ? new Uint8Array(await data.arrayBuffer()) : null;
    },
    async removeFiles(paths) {
      if (paths.length) await sb.storage.from(BUCKET).remove(paths);
    },

    async list<T extends Row>(table: TableName, where: Where = {}, orderBy?: string) {
      let q = sb.from(table).select("*").eq("company_id", companyId);
      q = applyWhere(q, where);
      if (orderBy) q = q.order(orderBy.replace(/^-/, ""), { ascending: !orderBy.startsWith("-") });
      const rows = check(await q) as Record<string, unknown>[];
      return rows.map((r) => clean<T>(r));
    },
    async get<T extends Row>(table: TableName, id: string) {
      const { data } = await sb.from(table).select("*").eq("company_id", companyId).eq("id", id).maybeSingle();
      return data ? clean<T>(data) : null;
    },
    async insert(table, rows) {
      if (!rows.length) return [];
      const res = check(await sb.from(table).insert(rows.map((r) => ({ ...r, company_id: companyId }))).select("id"));
      return (res as { id: string }[]).map((r) => r.id);
    },
    async update(table, id, patch) {
      const { id: _i, company_id: _c, ...rest } = patch;
      void _i; void _c;
      check(await sb.from(table).update(rest).eq("company_id", companyId).eq("id", id));
    },
    async remove(table, id) {
      check(await sb.from(table).delete().eq("company_id", companyId).eq("id", id));
    },
    async removeWhere(table, where) {
      check(await applyWhere(sb.from(table).delete().eq("company_id", companyId), where));
    },
  };
}

// The company's subscription. If 0004_billing.sql hasn't been run yet the
// columns don't exist. Then nothing is locked (as before this feature), and
// the logs say so. The database's own lock only exists once 0004 has run.
export async function loadBilling(admin: SupabaseClient, companyId: string, companyName: string): Promise<Billing> {
  const { data, error } = await admin.from("companies").select(BILLING_COLS).eq("id", companyId).maybeSingle();
  if (error) console.error("loadBilling: run supabase/migrations/0004_billing.sql?", error.message);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    companyId, companyName,
    status: error ? "comp" : toBillingStatus(r.billing_status),
    hasCustomer: Boolean(r.stripe_customer_id),
    periodEnd: (r.billing_period_end as string | null) ?? null,
    cancelAtPeriodEnd: Boolean(r.billing_cancel_at_period_end),
    onboarding: (r.onboarding && typeof r.onboarding === "object" ? r.onboarding : {}) as Record<string, string>,
    columnsMissing: Boolean(error),
  };
}
