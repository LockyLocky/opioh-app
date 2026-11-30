import type {
  CatalogKind, Company, Equipment, LaborRate, Material, Member, Project, Role, Status, Ticket, TicketInput, TicketSummary,
} from "../types.ts";

export type CatalogItem = { labor: LaborRate; material: Material; equipment: Equipment };

// Everything the pages need from storage. Two versions exist: Supabase (real)
// and an in-memory demo. Every call is already limited to the signed-in
// person's company.
export interface Repo {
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
}
