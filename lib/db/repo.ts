import type {
  CatalogKind, Company, Equipment, LaborRate, Material, Member, Project, Role, Status, Ticket, TicketInput, TicketSummary,
} from "../types.ts";

export type CatalogItem = { labor: LaborRate; material: Material; equipment: Equipment };

// Tables added after the first version. They all have id + company_id and are
// read and written through the small generic calls at the bottom of Repo.
export const TABLES = [
  "ticket_reminders",
  "daily_reports",
  "daily_report_crew",
  "daily_report_photos",
  "contracts",
  "project_contracts",
  "sov_lines",
  "pay_apps",
  "pay_app_lines",
  "project_budgets",
  "job_cost_entries",
  "project_lien_info",
  "lien_waivers",
] as const;
export type TableName = (typeof TABLES)[number];
export type Where = Record<string, string | number | boolean | null>;
export type Row = { id: string } & Record<string, unknown>;

// Everything the pages need from storage. Two versions exist: Supabase (real)
// and an in-memory demo. Every call is already limited to the signed-in
// person's company.
export interface Repo {
  // Throws (redirects to the subscribe page) when this company can't change
  // data right now: the sample company, or a lapsed subscription. Call it before
  // side effects that don't go through a write below, like sending an email.
  assertWritable(): void;

  getCompany(): Promise<Company>;
  updateCompany(patch: Partial<Omit<Company, "id">>): Promise<void>;

  listCatalog<K extends CatalogKind>(kind: K): Promise<CatalogItem[K][]>;
  saveCatalogItem<K extends CatalogKind>(kind: K, item: Partial<CatalogItem[K]>): Promise<void>;
  deleteCatalogItem(kind: CatalogKind, id: string): Promise<void>;

  listProjects(): Promise<Project[]>;
  saveProject(p: Partial<Project>): Promise<string>;

  listTickets(): Promise<TicketSummary[]>;
  getTicket(id: string): Promise<Ticket | null>;
  createTicket(input: TicketInput): Promise<string>;
  updateTicket(id: string, input: TicketInput): Promise<void>;
  deleteTicket(id: string): Promise<void>;
  signTicket(id: string, signerName: string, signaturePng: string): Promise<void>;
  setStatus(id: string, status: Status): Promise<void>;
  addPhoto(ticketId: string, bytes: Uint8Array, contentType: string, caption: string): Promise<void>;
  deletePhoto(ticketId: string, photoId: string): Promise<void>;

  listMembers(): Promise<Member[]>;
  addMember(m: { email: string; full_name: string; role: Role; password: string }): Promise<void>;
  updateMemberRole(userId: string, role: Role): Promise<void>;

  setRemindersPaused(ticketId: string, paused: boolean): Promise<void>;
  setExported(ticketIds: string[], at: string | null): Promise<void>;

  // Files (photos) for the add-on features, in the company's private storage.
  putFile(folder: string, bytes: Uint8Array, contentType: string): Promise<string>;
  fileUrls(paths: string[]): Promise<string[]>;
  readFile(path: string): Promise<Uint8Array | null>;
  removeFiles(paths: string[]): Promise<void>;

  // Generic access to the add-on tables, always limited to this company.
  // orderBy is a column name, with a leading "-" for newest/largest first.
  list<T extends Row>(table: TableName, where?: Where, orderBy?: string): Promise<T[]>;
  get<T extends Row>(table: TableName, id: string): Promise<T | null>;
  insert(table: TableName, rows: Record<string, unknown>[]): Promise<string[]>;
  update(table: TableName, id: string, patch: Record<string, unknown>): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  removeWhere(table: TableName, where: Where): Promise<void>;
}
