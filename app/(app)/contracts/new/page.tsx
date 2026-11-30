import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { createContractAction } from "../actions";

export const metadata = { title: "New contract" };

export default async function NewContractPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return <p className="text-sm text-muted">Only owners and admins can build contracts.</p>;
  const projects = (await repo.listProjects()).filter((p) => p.active);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="text-sm text-muted"><Link href="/contracts" className="hover:text-ink">Contracts</Link> /</p>
        <h1 className="h1">New contract</h1>
        <p className="text-sm text-muted">Pick the job, or add the one you&apos;re bidding. You&apos;ll fill in the scope, estimate and price next.</p>
      </div>
      <ActionForm action={createContractAction} submitLabel="Start the contract" className="card space-y-4 p-4 sm:p-5">
        <div>
          <label className="label" htmlFor="project_id">Job</label>
          <select id="project_id" name="project_id" className="input" defaultValue={q.project ?? ""}>
            <option value="">A new job (fill in below)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.gc_name ? ` · ${p.gc_name}` : ""}</option>)}
          </select>
        </div>
        <fieldset className="space-y-4 rounded-lg border border-line p-4">
          <legend className="px-1 text-sm font-semibold">New job (only if not picked above)</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <F name="name" label="Project name" />
            <F name="number" label="Your job number" />
            <div className="sm:col-span-2"><F name="address" label="Site address" /></div>
            <F name="gc_name" label="General contractor" />
            <F name="gc_contact_name" label="GC contact (PM or estimator)" />
            <F name="gc_contact_email" label="GC contact email" type="email" />
          </div>
        </fieldset>
      </ActionForm>
    </div>
  );
}

function F({ name, label, type }: { name: string; label: string; type?: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} className="input" />
    </div>
  );
}
