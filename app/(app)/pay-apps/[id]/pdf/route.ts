import { getContext, isAdmin } from "@/lib/db";
import { getPayApp } from "@/lib/payapps-store";
import { buildPayAppPdf } from "@/lib/pdf-payapp";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return new Response("Only owners and admins can see pay applications.", { status: 403 });
  const p = await getPayApp(repo, id);
  if (!p) return new Response("Not found", { status: 404 });
  const project = (await repo.listProjects()).find((x) => x.id === p.app.project_id)!;
  const bytes = await buildPayAppPdf(p.computed, project, p.contract, session.company);
  const name = `Pay application ${p.app.number} ${project.name}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
