import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { loadProjectLien, type LienWaiver } from "@/lib/lien-store";
import { WAIVER_FORMS, WAIVER_TYPES, BOUNCED_CHECK_RULE } from "@/lib/lien-forms";
import type { PayApp } from "@/lib/payapp";
import { ActionForm } from "@/components/ActionForm";
import { money, shortDate } from "@/lib/format";
import { createWaiverAction, saveLienInfoAction } from "../../actions";
import { DeadlineBadge, NotLegalAdvice, WaiverBadge } from "../../ui";

export const metadata = { title: "Lien waivers" };

export default async function ProjectLienPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can see lien waivers.</p>;
  const project = (await repo.listProjects()).find((p) => p.id === projectId);
  if (!project) notFound();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const [lien, waivers, apps] = await Promise.all([
    loadProjectLien(repo, projectId, today),
    repo.list<LienWaiver>("lien_waivers", { project_id: projectId }, "-created_at"),
    repo.list<PayApp>("pay_apps", { project_id: projectId }, "-number"),
  ]);
  const e = lien.effective, saved = lien.info;
  const given = waivers.filter((w) => w.direction === "given");
  const received = waivers.filter((w) => w.direction === "received");

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/lien-waivers" className="hover:text-ink">Lien waivers</Link> /</p>
        <h1 className="h1">{project.name}</h1>
        <p className="text-sm text-muted">{[project.number && `Job ${project.number}`, project.gc_name, project.address].filter(Boolean).join(" · ")}</p>
      </div>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-3 font-bold">Nevada lien deadlines</h2>
        <ol className="space-y-3">
          {lien.deadlines.map((d) => (
            <li key={d.key} className="flex flex-wrap items-start justify-between gap-2 border-t border-line/70 pt-3 first:border-0 first:pt-0">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.title} <span className="text-xs font-normal text-muted">{d.statute}</span></p>
                <p className="text-sm text-muted">{d.detail}</p>
              </div>
              <div className="text-right">
                <DeadlineBadge d={d} />
                {d.due && d.state !== "done" && <p className="mt-1 text-sm font-semibold">{shortDate(d.due)}</p>}
              </div>
            </li>
          ))}
        </ol>
        {(lien.fromReports.first || lien.fromReports.last) && (
          <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs text-muted">
            Your {lien.fromReports.first && lien.fromReports.last ? "first and last days" : lien.fromReports.first ? "first day" : "last day"} of work {lien.fromReports.first && lien.fromReports.last ? "come" : "comes"} from daily reports
            ({shortDate(lien.reportRange!.first)} to {shortDate(lien.reportRange!.last)}). Enter them below if material was delivered on other days.
          </p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-4 sm:p-5">
          <h2 className="mb-1 font-bold">Job dates for the deadlines</h2>
          <p className="mb-3 text-sm text-muted">Leave a date blank if it hasn&apos;t happened. Owner details print on a notice of right to lien or a lien.</p>
          <ActionForm action={saveLienInfoAction} submitLabel="Save dates">
            <input type="hidden" name="project_id" value={projectId} />
            <div className="grid grid-cols-2 gap-3">
              <T name="owner_name" label="Property owner" v={e.owner_name} span />
              <T name="owner_address" label="Owner's address" v={e.owner_address} span />
              <T name="apn" label="Parcel number (APN)" v={e.apn} />
              <div />
              <D name="first_furnished" label="First day of work or delivery" v={saved?.first_furnished} ph={lien.fromReports.first ? e.first_furnished : null} />
              <D name="last_furnished" label="Last day of work or delivery" v={saved?.last_furnished} ph={lien.fromReports.last ? e.last_furnished : null} />
              <D name="nrl_delivered" label="Notice of right to lien delivered" v={saved?.nrl_delivered} />
              <D name="completion_date" label="Whole project completed" v={saved?.completion_date} />
              <D name="noc_recorded" label="Owner recorded notice of completion" v={saved?.noc_recorded} />
              <D name="lien_recorded" label="You recorded a lien" v={saved?.lien_recorded} />
            </div>
            <div className="space-y-2 text-sm">
              <C name="direct_with_owner" label="Our contract is directly with the owner (not through a GC)" v={e.direct_with_owner} />
              <C name="residential" label="Residential work (houses, apartments, condos)" v={e.residential} />
              <C name="paid_in_full" label="We've been paid in full on this job" v={e.paid_in_full} />
            </div>
          </ActionForm>
        </section>

        <section className="card p-4 sm:p-5">
          <h2 className="mb-1 font-bold">New waiver</h2>
          <p className="mb-3 text-sm text-muted">Waivers for pay applications are drafted automatically. Use this for anything else, or to ask a supplier or sub for theirs.</p>
          <ActionForm action={createWaiverAction} submitLabel="Create waiver">
            <input type="hidden" name="project_id" value={projectId} />
            <label className="block"><span className="label">Who is signing it?</span>
              <select name="direction" className="input" defaultValue="given">
                <option value="given">We are (we give it to the GC)</option>
                <option value="received">A supplier or sub (they give it to us)</option>
              </select>
            </label>
            <label className="block"><span className="label">Form</span>
              <select name="waiver_type" className="input" defaultValue="conditional_progress">
                {WAIVER_TYPES.map((t) => <option key={t} value={t}>{WAIVER_FORMS[t].title.join(" ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Amount</span><input name="payment_amount" className="input tabular-nums" inputMode="decimal" /></label>
              <label className="block"><span className="label">Pay application</span>
                <select name="pay_app_id" className="input" defaultValue="">
                  <option value="">None</option>
                  {apps.map((a) => <option key={a.id} value={a.id}>#{a.number} ({shortDate(a.period_to)})</option>)}
                </select>
              </label>
            </div>
            <label className="block"><span className="label">Supplier or sub name (if they&apos;re signing)</span><input name="claimant" className="input" /></label>
          </ActionForm>
          <p className="mt-3 text-xs text-muted">{BOUNCED_CHECK_RULE}</p>
        </section>
      </div>

      <WaiverList title="Waivers you give" empty="None yet. Sending a pay application drafts one." list={given} />
      <WaiverList title="Waivers from suppliers and subs" empty="None yet. Collect a conditional waiver from each supplier and sub before you pay them, and an unconditional one after." list={received} />
      <NotLegalAdvice />
    </div>
  );
}

function WaiverList({ title, empty, list }: { title: string; empty: string; list: LienWaiver[] }) {
  return (
    <section className="card overflow-x-auto">
      <h2 className="px-4 pt-4 font-bold sm:px-5">{title}</h2>
      {list.length === 0 ? <p className="px-4 py-3 text-sm text-muted sm:px-5">{empty}</p> : (
        <table className="mt-2 w-full min-w-[600px] text-sm">
          <tbody>
            {list.map((w) => (
              <tr key={w.id} className="border-t border-line/70">
                <td className="px-4 py-2 sm:px-5"><Link href={`/lien-waivers/${w.id}`} className="font-semibold hover:text-brand">{WAIVER_FORMS[w.waiver_type].short}</Link>
                  <p className="text-xs text-muted">{[w.direction === "received" ? w.claimant : "", w.invoice_ref].filter(Boolean).join(" · ")}</p></td>
                <td className="px-2 py-2 text-right tabular-nums">{money(w.payment_amount)}</td>
                <td className="px-4 py-2 text-right"><WaiverBadge w={w} />{w.status_date && <span className="block text-xs text-muted">{shortDate(w.status_date)}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function T({ name, label, v, span }: { name: string; label: string; v: string; span?: boolean }) {
  return <label className={`block ${span ? "col-span-2" : ""}`}><span className="label">{label}</span><input name={name} defaultValue={v} className="input" /></label>;
}
function D({ name, label, v, ph }: { name: string; label: string; v: string | null | undefined; ph?: string | null }) {
  return (
    <label className="block"><span className="label">{label}</span>
      <input name={name} type="date" defaultValue={v ?? ""} className="input" />
      {ph && <span className="mt-0.5 block text-xs text-muted">Using {shortDate(ph)} from daily reports</span>}
    </label>
  );
}
function C({ name, label, v }: { name: string; label: string; v: boolean }) {
  return <label className="flex items-center gap-2"><input type="checkbox" name={name} defaultChecked={v} className="h-4 w-4 accent-brand" />{label}</label>;
}
