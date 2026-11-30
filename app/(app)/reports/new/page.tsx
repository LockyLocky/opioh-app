import { getContext } from "@/lib/db";
import { DailyReportForm } from "@/components/DailyReportForm";
import { lastCrewByProject } from "@/lib/daily-reports";

export const metadata = { title: "New daily report" };

export default async function NewReportPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { repo } = await getContext();
  const { project } = await searchParams;
  const [projects, laborRates, lastCrew] = await Promise.all([repo.listProjects(), repo.listCatalog("labor"), lastCrewByProject(repo)]);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-1">Daily report</h1>
      <p className="mb-5 text-sm text-muted">Takes two minutes at the end of the day. Write down anything that held you up.</p>
      <DailyReportForm
        initial={{
          project_id: project ?? "", report_date: new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }),
          weather: "", temp_high: null, temp_low: null, work_performed: "", delays: "", delay_hours: 0, deliveries: "", visitors: "", safety: "", crew: [],
        }}
        projects={projects} laborRates={laborRates} lastCrew={lastCrew}
      />
    </div>
  );
}
