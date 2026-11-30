import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { money } from "@/lib/format";
import { loadAllBilling } from "@/lib/payapps-store";
import { loadAllJobCost } from "@/lib/jobcost-store";
import { loadAllLien, type LienWaiver } from "@/lib/lien-store";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see billing.</p>;
  const projects = (await repo.listProjects()).filter((p) => p.active);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [tickets, billing, costs, liens, waivers] = await Promise.all([
    repo.listTickets(), loadAllBilling(repo), loadAllJobCost(repo, projects.map((p) => p.id)),
    loadAllLien(repo, projects.map((p) => p.id), today), repo.list<LienWaiver>("lien_waivers"),
  ]);
  const urgent = liens.filter((l) => l.lien.deadlines.some((d) => d.state === "soon" || d.state === "overdue")).length;
  const openWaivers = waivers.filter((w) => w.status === "draft").length;
  const watch = costs.filter((c) => c.jc.status === "over" || c.jc.status === "watch").length;
  const latest = billing.map((b) => b.computed[b.computed.length - 1]).filter(Boolean);
  const held = latest.reduce((s, x) => s + x.retainage, 0);
  const unpaid = billing.flatMap((b) => b.computed).filter((x) => x.app.status === "submitted").reduce((s, x) => s + x.currentDue, 0);
  const toExport = tickets.filter((t) => t.status === "approved" && !t.exported_at);

  const cards = [
    {
      href: "/pay-apps", title: "Pay applications",
      body: "Monthly G702 / G703 billing with approved change orders folded in, and retainage tracked.",
      stat: `${money(unpaid)} billed, not paid · ${money(held)} retainage held`,
    },
    {
      href: "/lien-waivers", title: "Lien waivers and deadlines",
      body: "Nevada's statutory waiver forms filled in from your pay apps, and each job's lien deadlines.",
      stat: [urgent ? `${urgent} job${urgent === 1 ? "" : "s"} with a deadline coming up` : "No deadlines coming up", openWaivers ? `${openWaivers} waiver${openWaivers === 1 ? "" : "s"} to finish` : ""].filter(Boolean).join(" · "),
    },
    {
      href: "/job-cost", title: "Job cost vs. budget",
      body: "Labor from daily reports and costs you log, against each job's estimate.",
      stat: watch ? `${watch} job${watch === 1 ? "" : "s"} to watch` : "All jobs on track",
    },
    {
      href: "/export", title: "Export to accounting",
      body: "Download approved change orders for QuickBooks, Sage or Foundation.",
      stat: toExport.length ? `${toExport.length} ready · ${money(toExport.reduce((s, t) => s + t.total, 0))}` : "Nothing waiting",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="h1">Billing</h1>
        <p className="text-sm text-muted">Getting paid for the work: pay applications, retainage, lien waivers, job cost and accounting.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="card block p-4 hover:border-brand/50 hover:shadow-sm sm:p-5">
            <h2 className="font-bold">{c.title}</h2>
            <p className="mt-1 text-sm text-muted">{c.body}</p>
            <p className="mt-3 text-sm font-semibold text-brand-dark">{c.stat}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
