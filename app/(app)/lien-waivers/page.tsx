import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { loadAllLien, waiverTitle, type LienWaiver } from "@/lib/lien-store";
import { WAIVER_FORMS } from "@/lib/lien-forms";
import { money, shortDate } from "@/lib/format";
import type { PayApp } from "@/lib/payapp";
import { DeadlineBadge, NotLegalAdvice, WaiverBadge } from "./ui";

export const metadata = { title: "Lien waivers" };

export default async function LienWaiversPage({ searchParams }: { searchParams: Promise<{ pay_app?: string; show?: string }> }) {
  const { pay_app, show } = await searchParams;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see lien waivers.</p>;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const allProjects = await repo.listProjects();
  const projects = allProjects.filter((p) => p.active);
  const [liens, waivers, apps] = await Promise.all([
    loadAllLien(repo, projects.map((p) => p.id), today),
    repo.list<LienWaiver>("lien_waivers", {}, "-created_at"),
    repo.list<PayApp>("pay_apps"),
  ]);
  const name = (id: string) => allProjects.find((p) => p.id === id)?.name ?? "";
  const app = pay_app ? apps.find((a) => a.id === pay_app) : undefined;
  const open = (w: LienWaiver) => w.status === "draft" || (w.direction === "received" && w.status !== "received");
  const list = waivers.filter((w) => (app ? w.pay_app_id === app.id : true) && (show === "all" || app ? true : open(w)));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/billing" className="hover:text-ink">Billing</Link> /</p>
        <h1 className="h1">Lien waivers and deadlines</h1>
        <p className="text-sm text-muted">Nevada&apos;s four statutory waiver forms, filled in from your pay applications, plus the lien deadlines on each job so a right to lien never lapses by accident.</p>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="px-4 pt-4 font-bold sm:px-5">Lien deadlines by job</h2>
        <table className="mt-2 w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-xs text-muted">
            <th className="px-4 py-2 font-medium sm:px-5">Job</th><th className="px-2 py-2 font-medium">Next deadline</th>
            <th className="px-2 py-2 font-medium">Due</th><th className="px-4 py-2 font-medium"></th>
          </tr></thead>
          <tbody>
            {liens.map(({ projectId, lien }) => {
              const p = projects.find((x) => x.id === projectId)!;
              const nrl = lien.deadlines.find((d) => d.key === "nrl");
              const flag = nrl && (nrl.state === "overdue" || nrl.state === "soon") ? nrl : lien.next;
              return (
                <tr key={projectId} className="border-t border-line/70">
                  <td className="px-4 py-2 sm:px-5"><Link href={`/lien-waivers/project/${projectId}`} className="font-semibold hover:text-brand">{p.name}</Link><p className="text-xs text-muted">{p.gc_name}</p></td>
                  <td className="px-2 py-2">{flag ? flag.title : <span className="text-muted">{lien.deadlines.some((d) => d.state === "unknown") ? "Enter your work dates" : "Nothing open"}</span>}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{flag?.due ? shortDate(flag.due) : "-"}</td>
                  <td className="px-4 py-2 text-right">{flag && <DeadlineBadge d={flag} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
          <h2 className="font-bold">{app ? `Waivers for ${name(app.project_id)} pay application #${app.number}` : show === "all" ? "All waivers" : "Waivers to finish"}</h2>
          <div className="flex gap-3 text-sm">
            {app || show === "all" ? <Link href="/lien-waivers" className="text-brand hover:underline">Show only open ones</Link> : <Link href="/lien-waivers?show=all" className="text-brand hover:underline">Show all</Link>}
          </div>
        </div>
        {list.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted sm:px-5">{app ? "No waivers for this pay application yet. Open the job below to start one." : "Nothing waiting. Sending a pay application drafts the conditional waiver for you, and recording the payment drafts the unconditional one."}</p>
        ) : (
          <table className="mt-2 w-full min-w-[720px] text-sm">
            <thead><tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-medium sm:px-5">Waiver</th><th className="px-2 py-2 font-medium">Job</th><th className="px-2 py-2 font-medium">From / to</th>
              <th className="px-2 py-2 text-right font-medium">Amount</th><th className="px-4 py-2 font-medium">Status</th>
            </tr></thead>
            <tbody>
              {list.map((w) => (
                <tr key={w.id} className="border-t border-line/70">
                  <td className="px-4 py-2 sm:px-5"><Link href={`/lien-waivers/${w.id}`} className="font-semibold hover:text-brand">{WAIVER_FORMS[w.waiver_type].short}</Link><p className="text-xs text-muted">{w.invoice_ref || waiverTitle(w)}</p></td>
                  <td className="px-2 py-2">{name(w.project_id)}</td>
                  <td className="px-2 py-2">{w.direction === "given" ? <>You → {w.customer || "GC"}</> : <>{w.claimant || "Supplier"} → you</>}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{money(w.payment_amount)}</td>
                  <td className="px-4 py-2"><WaiverBadge w={w} />{w.status_date && <span className="block text-xs text-muted">{shortDate(w.status_date)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card p-4 text-sm sm:p-5">
        <h2 className="mb-2 font-bold">Which form do I use?</h2>
        <ul className="space-y-1.5">
          {Object.values(WAIVER_FORMS).map((f) => (
            <li key={f.statute}><b>{f.short}.</b> <span className="text-muted">{f.when}</span></li>
          ))}
        </ul>
      </section>
      <NotLegalAdvice />
    </div>
  );
}
