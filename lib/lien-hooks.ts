import { getPayApp } from "./payapps-store.ts";
import { newWaiver, type LienWaiver } from "./lien-store.ts";
import type { WaiverType } from "./lien-forms.ts";
import type { Repo } from "./db/repo.ts";

// Pay applications draft the matching lien waiver for you:
//  - sending a pay app drafts a CONDITIONAL waiver (safe to hand over before you're paid)
//  - recording the payment drafts the UNCONDITIONAL one, to sign once the check clears
// The last application on a job (nothing left to bill, retainage released) gets the final forms.

async function draft(repo: Repo, payAppId: string, paid: boolean) {
  const p = await getPayApp(repo, payAppId);
  if (!p) return;
  const final = p.computed.balanceToFinish <= 0.005;
  const type: WaiverType = `${paid ? "unconditional" : "conditional"}_${final ? "final" : "progress"}`;
  const existing = await repo.list<LienWaiver>("lien_waivers", { pay_app_id: payAppId });
  if (existing.some((w) => w.direction === "given" && w.waiver_type === type)) return;

  const [company, projects] = await Promise.all([repo.getCompany(), repo.listProjects()]);
  const project = projects.find((x) => x.id === p.app.project_id);
  if (!project) return;
  const amount = paid ? p.app.amount_paid ?? p.computed.currentDue : p.computed.currentDue;
  const cos = p.computed.lines.filter((l) => l.sov.ticket_id && l.thisPeriod > 0).map((l) => l.sov.item_no).filter(Boolean);
  await newWaiver(repo, project, company.name, {
    direction: "given", waiver_type: type, pay_app_id: payAppId,
    invoice_ref: `Pay application #${p.app.number}${project.number ? ` (job ${project.number})` : ""}`,
    payment_amount: amount,
    payment_period: final ? `Through ${p.app.period_to}` : "",
    notes: [
      paid ? "Sign and send this only after the check has cleared the bank." : "Drafted when the pay application was sent. Fine to send now: it only takes effect once you're paid.",
      cos.length ? `Includes change orders ${cos.join(", ")}.` : "",
    ].filter(Boolean).join(" "),
  });
}

export async function onPayAppSubmitted(repo: Repo, payAppId: string) {
  await draft(repo, payAppId, false);
}

export async function onPayAppPaid(repo: Repo, payAppId: string) {
  await draft(repo, payAppId, true);
}
