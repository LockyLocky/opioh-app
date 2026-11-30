import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { saveProject } from "../settings/actions";
import { money } from "@/lib/format";
import type { Project } from "@/lib/types";
import { listContractsSafe } from "@/lib/contracts-store";
import { STATUS_LABEL, contractNo, type GcContract } from "@/lib/contracts";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const { session, repo } = await getContext();
  const admin = isAdmin(session);
  const [projects, tickets, contracts] = await Promise.all([repo.listProjects(), repo.listTickets(), admin ? listContractsSafe(repo) : Promise.resolve([] as GcContract[])]);
  // The job's contract: the accepted one, else the latest proposal.
  const contractOf = (pid: string) => contracts.find((c) => c.project_id === pid && c.status === "accepted") ?? contracts.find((c) => c.project_id === pid);
  const stats = (pid: string) => {
    const ts = tickets.filter((t) => t.project_id === pid);
    return {
      count: ts.length,
      open: ts.filter((t) => ["signed", "submitted", "approved"].includes(t.status)).reduce((s, t) => s + t.total, 0),
      billed: ts.filter((t) => t.status === "billed").reduce((s, t) => s + t.total, 0),
    };
  };
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="h1">Projects</h1>
      <div className="space-y-4">
        {projects.length === 0 && <p className="text-sm text-muted">No projects yet. Add your first one below.</p>}
        {projects.map((p) => {
          const st = stats(p.id);
          return (
            <details key={p.id} id={p.id} className="card group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{p.name} {!p.active && <span className="badge bg-paper text-muted">Closed</span>}</p>
                  <p className="text-sm text-muted">{[p.number && `Job ${p.number}`, p.gc_name].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <Link href={`/tickets?project=${p.id}`} className="text-muted hover:text-ink">{st.count} tickets</Link>
                  {admin && (() => {
                    const c = contractOf(p.id);
                    return c
                      ? <Link href={`/contracts/${c.id}`} className="text-muted hover:text-ink">{contractNo(c.number)} <span className={`badge ${STATUS_LABEL[c.status][1]}`}>{STATUS_LABEL[c.status][0]}</span></Link>
                      : <Link href={`/contracts/new?project=${p.id}`} className="text-brand hover:underline">+ Contract</Link>;
                  })()}
                  {admin && <span className="text-muted">Open <b className="text-ink tabular-nums">{money(st.open)}</b></span>}
                  {admin && <span className="text-muted">Billed <b className="text-ink tabular-nums">{money(st.billed)}</b></span>}
                  <Link href={`/tickets/new?project=${p.id}`} className="btn-secondary btn-sm">+ Ticket</Link>
                </div>
              </summary>
              {admin && (
                <div className="border-t border-line p-4">
                  <ProjectForm p={p} />
                </div>
              )}
            </details>
          );
        })}
      </div>
      <section className="card p-4 sm:p-5">
        <h2 className="mb-4 font-bold">Add a project</h2>
        <ProjectForm />
      </section>
    </div>
  );
}

function ProjectForm({ p }: { p?: Project }) {
  return (
    <ActionForm action={saveProject} submitLabel={p ? "Save project" : "Add project"} resetOnOk={!p}>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="name" label="Project name" v={p?.name} required />
        <F name="number" label="Your job number" v={p?.number} />
        <div className="sm:col-span-2"><F name="address" label="Site address" v={p?.address} /></div>
        <F name="gc_name" label="General contractor" v={p?.gc_name} />
        <F name="gc_contact_name" label="GC contact (super or PM)" v={p?.gc_contact_name} />
        <F name="gc_contact_email" label="GC contact email" v={p?.gc_contact_email} type="email" />
        {p && (
          <label className="flex items-center gap-2 self-end pb-3 text-sm">
            <input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5 accent-brand" /> Active (shows up for new tickets)
          </label>
        )}
      </div>
    </ActionForm>
  );
}

function F({ name, label, v, required, type }: { name: string; label: string; v?: string; required?: boolean; type?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input name={name} defaultValue={v ?? ""} required={required} type={type} className="input" />
    </div>
  );
}
