import { getContext, isAdmin, isDemo } from "@/lib/db";
import { buildChangeOrderPdf } from "@/lib/pdf";
import { coNo, ticketNo } from "@/lib/format";
import { markOnboarding } from "@/lib/billing-store";
import { coContractSum } from "@/lib/contracts-store";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  // The change order PDF shows prices, so it's for owners and admins.
  if (!isAdmin(session)) return new Response("Only owners and admins can open the priced change order.", { status: 403 });
  const t = await repo.getTicket(id);
  if (!t) return new Response("Not found", { status: 404 });
  const bytes = await buildChangeOrderPdf(t, session.company, await coContractSum(repo, t));
  // Ticks "Download the change order PDF" on the getting started checklist.
  if (session.access === "full" && t.status !== "draft" && !isDemo()) await markOnboarding(session.billing.companyId, session.billing.onboarding, "pdf");
  const name = `${coNo(t.co_number) || ticketNo(t.number)} ${t.title}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
