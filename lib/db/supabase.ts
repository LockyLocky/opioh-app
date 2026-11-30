import type { SupabaseClient } from "@supabase/supabase-js";
import { priceTicket } from "../pricing.ts";
import { statusTimestamps } from "./status.ts";
import { supabaseAdmin } from "../supabase/admin.ts";
import type { CatalogItem, Repo, Row, TableName, Where } from "./repo.ts";
import type {
  CatalogKind, Company, EquipmentLine, Member, LaborLine, MaterialLine, Project, SessionInfo, Ticket, TicketInput, TicketSummary,
} from "../types.ts";

const TABLE: Record<CatalogKind, string> = { labor: "labor_rates", material: "materials", equipment: "equipment" };
const BUCKET = "ticket-photos";

// Postgres numeric comes back as a string; turn the known number columns into numbers.
const NUM = new Set([
  "labor_markup_pct", "material_markup_pct", "equipment_markup_pct", "material_tax_pct", "total",
  "reg_rate", "ot_rate", "dt_rate", "unit_cost", "rate", "workers", "reg_hours", "ot_hours", "dt_hours", "quantity",
  // add-on tables
  "amount", "temp_high", "temp_low", "delay_hours", "hours",
  "cost_rate", "labor_hours", "labor_cost", "material_cost", "equipment_cost", "other_cost",
  "contract_amount", "retainage_pct", "scheduled_value", "this_period", "stored", "amount_paid",
  "payment_amount", "disputed_amount",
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

export async function loadSupabaseSession(sb: SupabaseClient): Promise<SessionInfo | null> {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: m } = await sb
    .from("company_members")
    .select("role, full_name, email, companies(*)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!m || !m.companies) return null;
  return {
    userId: user.id,
    email: user.email ?? m.email,
    fullName: m.full_name || user.email || "",
    role: m.role,
    company: nums<Company>(m.companies as unknown as Record<string, unknown>),
  };
}

export function createSupabaseRepo(sb: SupabaseClient, session: SessionInfo): Repo {
  const companyId = session.company.id;

  const summaryCols =
    "id, number, co_number, project_id, work_date, title, status, total, needs_pricing, created_at, signed_at, submitted_at, approved_at, billed_at, created_by_name, reminders_paused, exported_at, projects(name, gc_name)";
  const toSummary = (r: Record<string, unknown>): TicketSummary => {
    const p = r.projects as { name: string; gc_name: string } | null;
    const { projects: _p, ...rest } = r;
    void _p;
    return { ...nums<TicketSummary>(rest), project_name: p?.name ?? "", gc_name: p?.gc_name ?? "" };
  };

  async function writeLines(ticketId: string, input: TicketInput) {
    for (const t of ["ticket_labor", "ticket_materials", "ticket_equipment"]) {
      check(await sb.from(t).delete().eq("ticket_id", ticketId));
    }
    const base = (i: number) => ({ ticket_id: ticketId, company_id: companyId, position: i });
    if (input.labor.length) check(await sb.from("ticket_labor").insert(input.labor.map((l, i) => ({ ...base(i), ...l }))));
    if (input.materials.length) check(await sb.from("ticket_materials").insert(input.materials.map((l, i) => ({ ...base(i), ...l }))));
    if (input.equipment.length) check(await sb.from("ticket_equipment").insert(input.equipment.map((l, i) => ({ ...base(i), ...l }))));
  }

  async function nextCoNumber() {
    const { data: last } = await sb.from("tickets").select("co_number").eq("company_id", companyId)
      .not("co_number", "is", null).order("co_number", { ascending: false }).limit(1).maybeSingle();
    return ((last?.co_number as number | undefined) ?? 0) + 1;
  }

  function header(input: TicketInput) {
    return {
      project_id: input.project_id, work_date: input.work_date, title: input.title,
      description: input.description, gc_reference: input.gc_reference,
    };
  }

  return {
    async getCompany() {
      return nums<Company>(check(await sb.from("companies").select("*").eq("id", companyId).single()));
    },
    async updateCompany(patch) {
      check(await sb.from("companies").update(patch).eq("id", companyId));
    },

    async listCatalog<K extends CatalogKind>(kind: K) {
      const rows = check(await sb.from(TABLE[kind]).select("*").eq("company_id", companyId).order("name"));
      return (rows ?? []).map((r) => nums<CatalogItem[K]>(r));
    },
    async saveCatalogItem(kind, item) {
      const { id, ...rest } = item as { id?: string };
      if (id) check(await sb.from(TABLE[kind]).update(rest).eq("id", id).eq("company_id", companyId));
      else check(await sb.from(TABLE[kind]).insert({ ...rest, company_id: companyId }));
    },
    async deleteCatalogItem(kind, id) {
      // Old tickets keep their copied prices, so removing a price-book row is safe.
      check(await sb.from(TABLE[kind]).delete().eq("id", id).eq("company_id", companyId));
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
      const rows = check(await sb.from("tickets").select(summaryCols).eq("company_id", companyId).order("number", { ascending: false }));
      return (rows ?? []).map((r) => toSummary(r as Record<string, unknown>));
    },

    async getTicket(id) {
      const { data: r } = await sb.from("tickets").select("*, projects(*)").eq("id", id).eq("company_id", companyId).maybeSingle();
      if (!r) return null;
      const [labor, materials, equipment, photos] = await Promise.all([
        sb.from("ticket_labor").select("*").eq("ticket_id", id).order("position"),
        sb.from("ticket_materials").select("*").eq("ticket_id", id).order("position"),
        sb.from("ticket_equipment").select("*").eq("ticket_id", id).order("position"),
        sb.from("ticket_photos").select("*").eq("ticket_id", id).order("created_at"),
      ]);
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

    async createTicket(input) {
      const c = session.company;
      const markups = {
        labor_markup_pct: c.labor_markup_pct, material_markup_pct: c.material_markup_pct,
        equipment_markup_pct: c.equipment_markup_pct, material_tax_pct: c.material_tax_pct,
      };
      const price = priceTicket(input, markups);
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: last } = await sb.from("tickets").select("number").eq("company_id", companyId)
          .order("number", { ascending: false }).limit(1).maybeSingle();
        const number = Math.max(1000, last?.number ?? 0) + 1;
        const res = await sb.from("tickets").insert({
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

    async updateTicket(id, input) {
      const cur = check(await sb.from("tickets").select("labor_markup_pct, material_markup_pct, equipment_markup_pct, material_tax_pct").eq("id", id).single());
      const price = priceTicket(input, nums(cur));
      await writeLines(id, input);
      check(await sb.from("tickets").update({ ...header(input), total: price.total, needs_pricing: price.needsPricing }).eq("id", id).eq("company_id", companyId));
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
