import { getContext, isAdmin } from "@/lib/db";
import { SettingsTabs } from "@/components/SettingsTabs";
import { ActionForm } from "@/components/ActionForm";
import { saveCompany } from "./actions";
import { runSetupChecks } from "@/lib/db/health";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { session, repo } = await getContext();
  const c = await repo.getCompany();
  const admin = isAdmin(session);
  const checks = session.role === "owner" ? await runSetupChecks(session.company.id) : [];
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-4">Settings</h1>
      <SettingsTabs current="/settings" />
      {!admin ? (
        <p className="text-sm text-muted">Only owners and admins can change company settings.</p>
      ) : (
        <ActionForm action={saveCompany} submitLabel="Save settings">
          <section className="card space-y-4 p-4 sm:p-5">
            <h2 className="font-bold">Company details <span className="text-sm font-normal text-muted">(printed on every change order)</span></h2>
            <Field name="name" label="Company name" value={c.name} required />
            <Field name="address" label="Address" value={c.address} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="phone" label="Phone" value={c.phone} />
              <Field name="license_no" label="Contractor license" value={c.license_no} />
            </div>
          </section>
          <section className="card space-y-4 p-4 sm:p-5">
            <div>
              <h2 className="font-bold">Markup and tax</h2>
              <p className="text-sm text-muted">Applied automatically when a ticket is priced. Use what your subcontracts allow for overhead and profit.</p>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Field name="labor_markup_pct" label="Labor markup %" value={c.labor_markup_pct} num />
              <Field name="material_markup_pct" label="Material markup %" value={c.material_markup_pct} num />
              <Field name="equipment_markup_pct" label="Equipment markup %" value={c.equipment_markup_pct} num />
              <Field name="material_tax_pct" label="Sales tax on materials %" value={c.material_tax_pct} num />
            </div>
          </section>
          <section className="card space-y-2 p-4 sm:p-5">
            <label className="font-bold" htmlFor="co_terms">Change order terms</label>
            <p className="text-sm text-muted">Printed at the bottom of each change order.</p>
            <textarea id="co_terms" name="co_terms" rows={3} className="input" defaultValue={c.co_terms} />
          </section>
        </ActionForm>
      )}
      {checks.length > 0 && (
        <section className="card mt-6 p-4 sm:p-5">
          <h2 className="mb-3 font-bold">Setup check</h2>
          <ul className="space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.name} className="flex gap-2">
                <span className={c.ok ? "text-brand" : "text-bad"}>{c.ok ? "✓" : "✕"}</span>
                <span><span className="font-semibold">{c.name}:</span> <span className="text-muted">{c.detail}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Field({ name, label, value, required, num }: { name: string; label: string; value: string | number; required?: boolean; num?: boolean }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} defaultValue={value} required={required} className="input" inputMode={num ? "decimal" : undefined} />
    </div>
  );
}
