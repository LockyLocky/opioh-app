import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";

export const metadata = { title: "More" };

// The phone menu for everything that doesn't fit in the bottom bar.
export default async function MorePage() {
  const { session } = await getContext();
  const admin = isAdmin(session);
  const groups: { title: string; items: { href: string; label: string; sub: string }[] }[] = [
    {
      title: "Jobs",
      items: [
        { href: "/projects", label: "Projects", sub: "Jobs, GCs and contacts" },
        ...(admin ? [{ href: "/contracts", label: "Contracts", sub: "Original contracts the GC signs online" }] : []),
      ],
    },
    ...(admin ? [{
      title: "Billing",
      items: [
        { href: "/pay-apps", label: "Pay applications", sub: "Monthly billing and retainage" },
        { href: "/lien-waivers", label: "Lien waivers", sub: "Nevada forms and lien deadlines" },
        { href: "/job-cost", label: "Job cost", sub: "Cost to date vs. budget" },
        { href: "/export", label: "Export to accounting", sub: "QuickBooks, Sage, Foundation" },
      ],
    }] : []),
    {
      title: "Account",
      items: [
        ...(admin ? [{ href: "/start", label: "Getting started", sub: "Checklist to set up and try every feature" }] : []),
        { href: "/settings", label: "Settings", sub: admin ? "Company, markups, price book, team" : "Team and price book" },
        { href: "/subscribe", label: "Subscription", sub: "Plan, payment and invoices" },
      ],
    },
  ];
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="h1">More</h1>
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="label">{g.title}</h2>
          <div className="card divide-y divide-line">
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className="flex items-center justify-between p-4 hover:bg-paper/60">
                <span><span className="block font-semibold">{i.label}</span><span className="text-sm text-muted">{i.sub}</span></span>
                <span className="text-muted">›</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
