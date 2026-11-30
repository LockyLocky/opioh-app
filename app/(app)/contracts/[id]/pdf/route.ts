import { getContext, isAdmin } from "@/lib/db";
import { getContract } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";
import { buildContractPdf } from "@/lib/pdf-contract";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return new Response("Only owners and admins can open contracts.", { status: 403 });
  const c = await getContract(repo, id);
  if (!c) return new Response("Not found", { status: 404 });
  const bytes = await buildContractPdf(c, await repo.getCompany());
  const name = `${contractNo(c.number)} ${c.title}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
