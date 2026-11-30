import { getContext, isAdmin } from "@/lib/db";
import { SettingsTabs } from "@/components/SettingsTabs";
import { deleteCatalog, saveCatalog } from "../actions";
import type { CatalogKind } from "@/lib/types";

export const metadata = { title: "Price book" };

type ColDef = { name: string; label: string; width: string; num?: boolean };
const COLS: Record<CatalogKind, ColDef[]> = {
  labor: [
    { name: "name", label: "Classification", width: "flex-[3] min-w-[10rem]" },
    { name: "reg_rate", label: "Regular $/hr", width: "flex-1 min-w-[5.5rem]", num: true },
    { name: "ot_rate", label: "Overtime $/hr", width: "flex-1 min-w-[5.5rem]", num: true },
    { name: "dt_rate", label: "Double time $/hr", width: "flex-1 min-w-[5.5rem]", num: true },
    { name: "cost_rate", label: "Your cost $/hr", width: "flex-1 min-w-[5.5rem]", num: true },
  ],
  material: [
    { name: "name", label: "Material", width: "flex-[3] min-w-[12rem]" },
    { name: "unit", label: "Unit", width: "flex-1 min-w-[4rem]" },
    { name: "unit_cost", label: "Your cost", width: "flex-1 min-w-[5.5rem]", num: true },
  ],
  equipment: [
    { name: "name", label: "Equipment", width: "flex-[3] min-w-[12rem]" },
    { name: "unit", label: "Unit (hr/day)", width: "flex-1 min-w-[4rem]" },
    { name: "rate", label: "Rate", width: "flex-1 min-w-[5.5rem]", num: true },
  ],
};

const TITLES: Record<CatalogKind, [string, string]> = {
  labor: ["Labor rates", "Your billing rate per hour for each classification (burdened, before markup). \"Your cost\" is what an hour actually costs you in wages and burden; it's used for job cost and never shown to GCs."],
  material: ["Materials", "Your cost per unit. Foremen pick from this list; markup and tax are added on the change order."],
  equipment: ["Equipment", "Rental or owned-equipment rates."],
};

export default async function RatesPage() {
  const { session, repo } = await getContext();
  const admin = isAdmin(session);
  const data = {
    labor: await repo.listCatalog("labor"),
    material: await repo.listCatalog("material"),
    equipment: await repo.listCatalog("equipment"),
  };
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="h1 mb-4">Settings</h1>
      <SettingsTabs current="/settings/rates" />
      {!admin && <p className="mb-4 text-sm text-muted">Only owners and admins can change the price book.</p>}
      <div className="space-y-6">
        {(Object.keys(COLS) as CatalogKind[]).map((kind) => (
          <section key={kind} className="card p-4 sm:p-5">
            <h2 className="font-bold">{TITLES[kind][0]}</h2>
            <p className="mb-3 text-sm text-muted">{TITLES[kind][1]}</p>
            <div className="hidden gap-2 pb-1 sm:flex">
              {COLS[kind].map((c) => <span key={c.name} className={`label mb-0 ${c.width}`}>{c.label}</span>)}
              <span className="label mb-0 w-12 text-center">On</span>
              <span className="w-[8.5rem]" />
            </div>
            <div className="space-y-2">
              {(data[kind] as unknown as Record<string, string | number | boolean>[]).map((row) => (
                <div key={String(row.id)} className="flex flex-wrap items-center gap-2 border-b border-line/60 pb-2 sm:flex-nowrap sm:border-0 sm:pb-0">
                  <form action={saveCatalog} className="contents">
                    <input type="hidden" name="kind" value={kind} />
                    <input type="hidden" name="id" value={String(row.id)} />
                    {COLS[kind].map((c) => (
                      <input key={c.name} name={c.name} aria-label={c.label} defaultValue={String(row[c.name])} disabled={!admin}
                        inputMode={c.num ? "decimal" : undefined} className={`input ${c.width} ${c.num ? "tabular-nums" : ""}`} />
                    ))}
                    <label className="flex w-12 justify-center" title="Show to foremen">
                      <input type="checkbox" name="active" defaultChecked={Boolean(row.active)} disabled={!admin} className="h-5 w-5 accent-brand" />
                    </label>
                    {admin && <button className="btn-secondary btn-sm w-16">Save</button>}
                  </form>
                  {admin && (
                    <form action={deleteCatalog}>
                      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={String(row.id)} />
                      <button className="btn-sm text-bad" aria-label="Delete">Delete</button>
                    </form>
                  )}
                </div>
              ))}
              {admin && (
                <form action={saveCatalog} className="flex flex-wrap items-center gap-2 pt-2 sm:flex-nowrap">
                  <input type="hidden" name="kind" value={kind} />
                  {COLS[kind].map((c) => (
                    <input key={c.name} name={c.name} aria-label={c.label} placeholder={c.name === "name" ? "Add new..." : c.label}
                      inputMode={c.num ? "decimal" : undefined} className={`input ${c.width}`} />
                  ))}
                  <span className="w-12" />
                  <button className="btn-primary btn-sm w-[8.5rem]">Add</button>
                </form>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
