import { getContext } from "@/lib/db";
import { getReport } from "@/lib/daily-reports";
import { buildDailyReportPdf } from "@/lib/pdf-daily";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  const r = await getReport(repo, id);
  if (!r) return new Response("Not found", { status: 404 });
  const project = (await repo.listProjects()).find((p) => p.id === r.project_id);
  const tickets = (await repo.listTickets()).filter((t) => t.project_id === r.project_id && t.work_date === r.report_date);
  const photos = await Promise.all(r.photos.map(async (p) => ({ caption: p.caption, bytes: await repo.readFile(p.storage_path) })));
  const bytes = await buildDailyReportPdf(r, project, tickets, photos, session.company);
  const name = `Daily report ${r.report_date} ${project?.name ?? ""}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
