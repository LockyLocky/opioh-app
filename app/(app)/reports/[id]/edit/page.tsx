import { notFound } from "next/navigation";
import { getContext } from "@/lib/db";
import { DailyReportForm } from "@/components/DailyReportForm";
import { getReport } from "@/lib/daily-reports";

export const metadata = { title: "Edit daily report" };

export default async function EditReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { repo } = await getContext();
  const [r, projects, laborRates] = await Promise.all([getReport(repo, id), repo.listProjects(), repo.listCatalog("labor")]);
  if (!r) notFound();
  const { id: _i, created_by_name: _c, created_at: _a, photos: _p, ...initial } = r;
  void _i; void _c; void _a; void _p;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-5">Edit daily report</h1>
      <DailyReportForm id={id} initial={initial} projects={projects} laborRates={laborRates} lastCrew={{}} />
    </div>
  );
}
