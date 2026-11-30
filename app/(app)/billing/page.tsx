import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { money } from "@/lib/format";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see billing.</p>;
  const tickets = await repo.listTickets();
  const toExport = tickets.filter((t) => t.status === "approved" && !t.exported_at);

  const cards = [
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
