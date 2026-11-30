import { notFound, redirect } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { TicketForm } from "@/components/TicketForm";
import { ticketNo } from "@/lib/format";

export const metadata = { title: "Edit ticket" };

export default async function EditTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  const t = await repo.getTicket(id);
  if (!t) notFound();
  const admin = isAdmin(session);
  if (t.status === "approved" || t.status === "billed" || (t.status !== "draft" && !admin)) redirect(`/tickets/${id}`);
  const [projects, laborRates, materials, equipment] = await Promise.all([
    repo.listProjects(), repo.listCatalog("labor"), repo.listCatalog("material"), repo.listCatalog("equipment"),
  ]);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h1 mb-5">Edit {ticketNo(t.number)}</h1>
      <TicketForm
        id={t.id} initial={t} projects={projects} laborRates={laborRates} materials={materials} equipment={equipment}
        markups={t} showPrices={admin} lockQuantities={t.status !== "draft"}
      />
    </div>
  );
}
