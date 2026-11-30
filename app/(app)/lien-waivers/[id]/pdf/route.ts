import { getContext, isAdmin } from "@/lib/db";
import type { LienWaiver } from "@/lib/lien-store";
import { buildLienWaiverPdf } from "@/lib/pdf-lien";
import { WAIVER_FORMS } from "@/lib/lien-forms";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return new Response("Only owners and admins can see lien waivers.", { status: 403 });
  const w = await repo.get<LienWaiver>("lien_waivers", id);
  if (!w) return new Response("Not found", { status: 404 });
  const bytes = await buildLienWaiverPdf(w);
  const name = `${WAIVER_FORMS[w.waiver_type].short} waiver ${w.property_name} ${w.invoice_ref}`.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").slice(0, 90).trim();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
