import "server-only";
import type { Repo, Row } from "./db/repo.ts";
import type { SessionInfo } from "./types.ts";
import { onboardingSteps, type OnboardingFacts } from "./onboarding.ts";
import { listContractsSafe } from "./contracts-store.ts";

// Reads what the company has done so far and builds the checklist.
export async function loadOnboarding(session: SessionInfo, repo: Repo) {
  const c = session.company;
  const [labor, material, projects, members, tickets, reports, budgets, payApps, waivers, contracts] = await Promise.all([
    repo.listCatalog("labor"), repo.listCatalog("material"), repo.listProjects(), repo.listMembers(), repo.listTickets(),
    repo.list<Row>("daily_reports"), repo.list<Row>("project_budgets"), repo.list<Row>("pay_apps"), repo.list<Row>("lien_waivers"),
    listContractsSafe(repo),
  ]);
  const facts: OnboardingFacts = {
    companyDetails: Boolean(c.address.trim() || c.phone.trim() || c.license_no.trim()),
    laborRates: labor.length, materials: material.length, projects: projects.length,
    contracts: contracts.filter((k) => k.status === "sent" || k.status === "accepted").length,
    foremen: members.filter((m) => m.role === "foreman").length,
    tickets: tickets.length,
    signed: tickets.filter((t) => t.status !== "draft").length,
    submitted: tickets.filter((t) => t.submitted_at).length,
    approved: tickets.filter((t) => t.approved_at).length,
    exported: tickets.filter((t) => t.exported_at).length,
    remindersOn: c.reminders_enabled,
    dailyReports: reports.length, budgets: budgets.length, payApps: payApps.length, lienWaivers: waivers.length,
    marks: session.billing.onboarding,
  };
  return onboardingSteps(facts);
}
