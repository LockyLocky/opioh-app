import { getContext, isAdmin } from "@/lib/db";
import { TicketForm } from "@/components/TicketForm";

export const metadata = { title: "New ticket" };

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { session, repo } = await getContext();
  const { project } = await searchParams;
  const [projects, laborRates, materials, equipment] = await Promise.all([
    repo.listProjects(), repo.listCatalog("labor"), repo.listCatalog("material"), repo.listCatalog("equipment"),
  ]);
  const c = session.company;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-1">New T&amp;M ticket</h1>
      <p className="mb-5 text-sm text-muted">Log the extra work, then hand the phone to the GC to sign.</p>
      <TicketForm
        initial={{ project_id: project ?? "", work_date: new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }), title: "", description: "", gc_reference: "", labor: [], materials: [], equipment: [] }}
        projects={projects} laborRates={laborRates} materials={materials} equipment={equipment}
        markups={{ labor_markup_pct: c.labor_markup_pct, material_markup_pct: c.material_markup_pct, equipment_markup_pct: c.equipment_markup_pct, material_tax_pct: c.material_tax_pct }}
        showPrices={isAdmin(session)} lockQuantities={false}
      />
    </div>
  );
}
