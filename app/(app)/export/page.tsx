import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { FORMATS } from "@/lib/export";
import { coNo, money, shortDate } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { applyFilter, filterQuery, readFilter } from "./filter";
import { markExported, saveAccounting } from "./actions";

export const metadata = { title: "Export to accounting" };

export default async function ExportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can export to accounting.</p>;
  const f = readFilter(sp);
  const [all, projects] = await Promise.all([repo.listTickets(), repo.listProjects()]);
  const list = applyFilter(all, f);
  const total = list.reduce((s, t) => s + t.total, 0);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const c = session.company;
  const q = filterQuery(f).toString();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/billing" className="hover:text-ink">Billing</Link> /</p>
        <h1 className="h1">Export to accounting</h1>
        <p className="text-sm text-muted">Download approved change orders as a file your accounting system can import, so nobody retypes them.</p>
      </div>

      <form className="card grid gap-3 p-4 sm:grid-cols-5 sm:items-end sm:p-5">
        <div className="sm:col-span-1">
          <label className="label" htmlFor="stage">Stage</label>
          <select id="stage" name="stage" defaultValue={f.stage} className="input">
            <option value="approved">Approved</option>
            <option value="billed">Billed</option>
            <option value="both">Approved and billed</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="project">Project</label>
          <select id="project" name="project" defaultValue={f.project} className="input">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">Approved from</label>
          <input id="from" name="from" type="date" defaultValue={f.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">to</label>
          <input id="to" name="to" type="date" defaultValue={f.to} className="input" />
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="hidden" name="fresh" value="0" />
          <input type="checkbox" name="fresh" value="1" defaultChecked={f.fresh} className="h-5 w-5 accent-brand" />
          Only ones not exported yet
        </label>
        <button className="btn-secondary sm:col-span-2">Show</button>
      </form>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="font-bold">{list.length} change order{list.length === 1 ? "" : "s"}</h2>
          <span className="text-lg font-bold tabular-nums">{money(total)}</span>
        </div>
        {list.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">Nothing matches. Approved change orders show up here once the GC signs them off.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium sm:px-5">CO</th><th className="px-2 py-2 font-medium">Project / GC</th>
                <th className="px-2 py-2 font-medium">Approved</th><th className="px-2 py-2 font-medium">Exported</th>
                <th className="px-4 py-2 text-right font-medium sm:px-5">Amount</th>
              </tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className="border-t border-line/70 align-top">
                    <td className="px-4 py-2 sm:px-5"><Link href={`/tickets/${t.id}`} className="font-semibold hover:text-brand">{coNo(t.co_number)}</Link> <StatusBadge status={t.status} /></td>
                    <td className="px-2 py-2"><p className="font-medium">{t.title}</p><p className="text-xs text-muted">{t.project_name} · {t.gc_name}</p></td>
                    <td className="whitespace-nowrap px-2 py-2 text-muted">{shortDate(t.approved_at)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-muted">{t.exported_at ? shortDate(t.exported_at) : "No"}</td>
                    <td className="px-4 py-2 text-right tabular-nums sm:px-5">{money(t.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {list.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <form action="/export/download" method="get" className="card space-y-3 p-4 sm:p-5">
            <h2 className="font-bold">1. Download the file</h2>
            {Object.entries(Object.fromEntries(new URLSearchParams(q))).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <div>
              <label className="label" htmlFor="format">Accounting system</label>
              <select id="format" name="format" className="input" defaultValue="qbo">
                {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="date">Invoice date</label>
              <input id="date" name="date" type="date" defaultValue={today} className="input" />
            </div>
            <button className="btn-primary w-full">Download</button>
            <ul className="space-y-1 text-xs text-muted">
              {Object.values(FORMATS).map((v) => <li key={v.label}><b>{v.label}:</b> {v.help}</li>)}
            </ul>
          </form>

          <section className="card space-y-3 p-4 sm:p-5">
            <h2 className="font-bold">2. After it imports, mark them</h2>
            <p className="text-sm text-muted">So they drop off this list next time and nobody bills them twice.</p>
            <ActionForm action={markExported} submitLabel={`Mark ${list.length} as exported`} className="space-y-3">
              {list.map((t) => <input key={t.id} type="hidden" name="id" value={t.id} />)}
              {list.some((t) => t.status === "approved") && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="also_billed" defaultChecked className="h-5 w-5 accent-brand" /> Also move approved ones to Billed
                </label>
              )}
            </ActionForm>
            {list.some((t) => t.exported_at) && (
              <ActionForm action={markExported} submitLabel="Undo: mark as not exported" className="space-y-2">
                <input type="hidden" name="undo" value="1" />
                {list.filter((t) => t.exported_at).map((t) => <input key={t.id} type="hidden" name="id" value={t.id} />)}
              </ActionForm>
            )}
          </section>
        </div>
      )}

      <details className="card">
        <summary className="cursor-pointer p-4 font-bold sm:px-5">Account names used in the files</summary>
        <div className="border-t border-line p-4 sm:p-5">
          <p className="mb-3 text-sm text-muted">Match these to the names in your QuickBooks chart of accounts and item list. QuickBooks creates any it doesn&apos;t find.</p>
          <ActionForm action={saveAccounting} submitLabel="Save">
            <div className="grid gap-4 sm:grid-cols-2">
              <F name="acct_ar_account" label="Receivables account (IIF)" v={c.acct_ar_account} />
              <F name="acct_income_account" label="Income account (IIF)" v={c.acct_income_account} />
              <F name="acct_item_name" label="Product / service item" v={c.acct_item_name} />
              <F name="acct_terms_days" label="Payment terms (days)" v={String(c.acct_terms_days)} />
            </div>
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

function F({ name, label, v }: { name: string; label: string; v: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} defaultValue={v} className="input" />
    </div>
  );
}
