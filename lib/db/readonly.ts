import type { Repo } from "./repo.ts";

// Every Repo call is a read or a write. Reads pass through; writes call
// onBlocked, which never returns (the app redirects to the subscribe page).
// A test checks every Repo call is in one of these lists, so a new write
// can't slip past the paywall unnoticed.
export const REPO_READS = [
  "getCompany", "listCatalog", "listProjects", "listTickets", "getTicket", "listMembers", "fileUrls", "readFile", "list", "get",
] as const satisfies readonly (keyof Repo)[];
export const REPO_WRITES = [
  "updateCompany", "saveCatalogItem", "deleteCatalogItem", "saveProject", "createTicket", "updateTicket", "deleteTicket",
  "signTicket", "setStatus", "addPhoto", "deletePhoto", "addMember", "updateMemberRole", "setRemindersPaused", "setExported",
  "putFile", "removeFiles", "insert", "update", "remove", "removeWhere", "assertWritable",
] as const satisfies readonly (keyof Repo)[];

export function readOnlyRepo(repo: Repo, onBlocked: () => never): Repo {
  const out = { ...repo } as Record<string, unknown>;
  for (const k of REPO_WRITES) out[k] = () => onBlocked();
  return out as unknown as Repo;
}
