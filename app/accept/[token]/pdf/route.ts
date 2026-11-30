import { findPublicContract } from "@/lib/contracts-public";
import { buildContractPdf } from "@/lib/pdf-contract";
import { contractNo } from "@/lib/contracts";

// The proposal PDF for the GC, from the private signing link.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await findPublicContract(token);
  if (!found || found.contract.status === "draft") return new Response("Not found", { status: 404 });
  const c = found.contract;
  const bytes = await buildContractPdf(c, found.company);
  const name = `${contractNo(c.number)} ${c.title}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
