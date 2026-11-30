import { coNo, ticketNo } from "./format.ts";
import { changeOrdersToFold, computeProject, monthEnd, type ComputedApp, type PayApp, type PayAppLine, type SovLine } from "./payapp.ts";
import type { Repo } from "./db/repo.ts";

// Reading and writing pay applications through the add-on tables.

export type Contract = {
  id: string;
  project_id: string;
  contract_amount: number;
  retainage_pct: number;
  contract_date: string | null;
  owner_name: string;
  owner_address: string;
  architect: string;
  billing_contact: string; // who at the GC receives pay apps
};

export const blankContract = (projectId: string): Omit<Contract, "id"> => ({
  project_id: projectId, contract_amount: 0, retainage_pct: 5, contract_date: null, owner_name: "", owner_address: "", architect: "", billing_contact: "",
});

export type ProjectBilling = {
  contract: Contract | null;
  sov: SovLine[];
  apps: PayApp[];
  lines: PayAppLine[];
  computed: ComputedApp[];
};

export async function loadProjectBilling(repo: Repo, projectId: string): Promise<ProjectBilling> {
  const [contracts, sov, apps] = await Promise.all([
    repo.list<Contract>("project_contracts", { project_id: projectId }),
    repo.list<SovLine>("sov_lines", { project_id: projectId }, "position"),
    repo.list<PayApp>("pay_apps", { project_id: projectId }, "number"),
  ]);
  const lines = (await repo.list<PayAppLine>("pay_app_lines")).filter((l) => apps.some((a) => a.id === l.pay_app_id));
  const contract = contracts[0] ?? null;
  return { contract, sov, apps, lines, computed: computeProject(contract?.contract_amount ?? 0, sov, apps, lines) };
}

// Everything at once, for the pay apps overview.
export async function loadAllBilling(repo: Repo) {
  const [contracts, sov, apps, lines] = await Promise.all([
    repo.list<Contract>("project_contracts"), repo.list<SovLine>("sov_lines", {}, "position"),
    repo.list<PayApp>("pay_apps", {}, "number"), repo.list<PayAppLine>("pay_app_lines"),
  ]);
  return contracts.map((c) => {
    const s = sov.filter((x) => x.project_id === c.project_id);
    const a = apps.filter((x) => x.project_id === c.project_id);
    return { contract: c, sov: s, apps: a, computed: computeProject(c.contract_amount, s, a, lines.filter((l) => a.some((x) => x.id === l.pay_app_id))) };
  });
}

export async function saveContract(repo: Repo, c: Omit<Contract, "id">) {
  const existing = (await repo.list<Contract>("project_contracts", { project_id: c.project_id }))[0];
  if (existing) await repo.update("project_contracts", existing.id, c);
  else await repo.insert("project_contracts", [c]);
}

// Replaces the base (non change order) schedule lines. Lines already billed can't be removed.
export async function saveSchedule(repo: Repo, projectId: string, rows: { id?: string; item_no: string; description: string; scheduled_value: number }[]) {
  const existing = await repo.list<SovLine>("sov_lines", { project_id: projectId });
  const used = new Set((await repo.list<PayAppLine>("pay_app_lines")).filter((l) => l.this_period || l.stored).map((l) => l.sov_line_id));
  const keep = new Set(rows.map((r) => r.id).filter(Boolean));
  for (const s of existing) {
    if (s.ticket_id || keep.has(s.id)) continue;
    if (used.has(s.id)) throw new Error(`"${s.description}" has been billed on a pay application, so it can't be removed. Set it to what's been billed instead.`);
    await repo.removeWhere("pay_app_lines", { sov_line_id: s.id });
    await repo.remove("sov_lines", s.id);
  }
  const base = rows.length;
  for (const [i, r] of rows.entries()) {
    const row = { item_no: r.item_no, description: r.description, scheduled_value: r.scheduled_value, position: i };
    if (r.id && existing.some((s) => s.id === r.id)) await repo.update("sov_lines", r.id, row);
    else {
      const [id] = await repo.insert("sov_lines", [{ ...row, project_id: projectId, ticket_id: null }]);
      // Add it to an open draft so it can be billed right away.
      const draft = (await repo.list<PayApp>("pay_apps", { project_id: projectId, status: "draft" }))[0];
      if (draft) await repo.insert("pay_app_lines", [{ pay_app_id: draft.id, sov_line_id: id, this_period: 0, stored: 0 }]);
    }
  }
  // Change order lines stay after the base lines.
  const cos = existing.filter((s) => s.ticket_id).sort((a, b) => a.position - b.position);
  for (const [i, s] of cos.entries()) await repo.update("sov_lines", s.id, { position: base + i });
}

export async function createPayApp(repo: Repo, projectId: string, opts: { today: string; final?: boolean }): Promise<string> {
  const b = await loadProjectBilling(repo, projectId);
  if (!b.contract) throw new Error("Set up the contract and schedule of values first.");
  if (b.apps.some((a) => a.status === "draft")) throw new Error("Finish or delete the draft pay application first.");
  const tickets = await repo.listTickets();
  let position = Math.max(-1, ...b.sov.map((s) => s.position)) + 1;
  const fold = opts.final ? [] : changeOrdersToFold(tickets, b.sov, projectId).sort((x, y) => (x.co_number ?? 0) - (y.co_number ?? 0));
  const newCoIds = fold.length
    ? await repo.insert("sov_lines", fold.map((t) => ({
      project_id: projectId, position: position++, item_no: coNo(t.co_number) || ticketNo(t.number),
      description: `Change order: ${t.title}`, scheduled_value: t.total, ticket_id: t.id,
    })))
    : [];
  const number = Math.max(0, ...b.apps.map((a) => a.number)) + 1;
  const [appId] = await repo.insert("pay_apps", [{
    project_id: projectId, number, period_to: monthEnd(opts.today), application_date: opts.today, status: "draft",
    retainage_pct: opts.final ? 0 : b.contract.retainage_pct, notes: opts.final ? "Final application: release of retainage." : "",
    submitted_at: null, paid_at: null, amount_paid: null,
  }]);
  // Last stored-materials balance carries forward until it's installed.
  const last = b.computed[b.computed.length - 1];
  const lines = [
    ...b.sov.map((s) => ({ pay_app_id: appId, sov_line_id: s.id, this_period: 0, stored: opts.final ? 0 : last?.lines.find((l) => l.sov.id === s.id)?.stored ?? 0 })),
    // T&M change orders are already done, so bill them in full.
    ...newCoIds.map((id, i) => ({ pay_app_id: appId, sov_line_id: id, this_period: fold[i].total, stored: 0 })),
  ];
  await repo.insert("pay_app_lines", lines);
  return appId;
}

export async function getPayApp(repo: Repo, id: string) {
  const app = await repo.get<PayApp>("pay_apps", id);
  if (!app) return null;
  const b = await loadProjectBilling(repo, app.project_id);
  const computed = b.computed.find((c) => c.app.id === id)!;
  const isLatest = b.apps[b.apps.length - 1]?.id === id;
  return { ...b, app, computed, isLatest };
}

export async function savePayAppEntries(repo: Repo, id: string, header: Pick<PayApp, "period_to" | "application_date" | "retainage_pct" | "notes">, entries: { sov_line_id: string; this_period: number; stored: number }[]) {
  const app = await repo.get<PayApp>("pay_apps", id);
  if (!app || app.status !== "draft") throw new Error("Only a draft pay application can be changed.");
  await repo.update("pay_apps", id, header);
  const lines = await repo.list<PayAppLine>("pay_app_lines", { pay_app_id: id });
  for (const e of entries) {
    const l = lines.find((x) => x.sov_line_id === e.sov_line_id);
    if (l) await repo.update("pay_app_lines", l.id, { this_period: e.this_period, stored: e.stored });
  }
}

// Sending it to the GC also moves the change orders billed on it to Billed.
export async function submitPayApp(repo: Repo, id: string) {
  const p = await getPayApp(repo, id);
  if (!p || p.app.status !== "draft") throw new Error("Only a draft can be submitted.");
  await repo.update("pay_apps", id, { status: "submitted", submitted_at: new Date().toISOString() });
  let billed = 0;
  for (const l of p.computed.lines) {
    if (!l.sov.ticket_id || l.thisPeriod <= 0) continue;
    const t = await repo.getTicket(l.sov.ticket_id);
    if (t?.status === "approved") { await repo.setStatus(t.id, "billed"); billed++; }
  }
  return billed;
}

export async function deletePayApp(repo: Repo, id: string) {
  const p = await getPayApp(repo, id);
  if (!p || p.app.status !== "draft" || !p.isLatest) throw new Error("Only the latest draft can be deleted.");
  await repo.removeWhere("pay_app_lines", { pay_app_id: id });
  await repo.remove("pay_apps", id);
}
