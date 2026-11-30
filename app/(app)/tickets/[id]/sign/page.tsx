import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/db";
import { SignaturePad } from "@/components/SignaturePad";
import { num, shortDate, ticketNo } from "@/lib/format";
import { laborLineHours } from "@/lib/pricing";

export const metadata = { title: "GC signature" };

// The screen the foreman hands to the GC's super. Shows quantities, not dollars.
export default async function SignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, repo } = await getContext();
  const t = await repo.getTicket(id);
  if (!t) notFound();
  if (t.status !== "draft") redirect(`/tickets/${id}`);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <p className="text-sm text-muted">{session.company.name} · Time &amp; material ticket {ticketNo(t.number)}</p>
        <h1 className="h1">{t.title}</h1>
        <p className="text-sm text-muted">{t.project.name} · {shortDate(t.work_date)}{t.gc_reference ? ` · ${t.gc_reference}` : ""}</p>
      </div>

      <div className="card divide-y divide-line text-sm">
        {t.description && <p className="p-4 whitespace-pre-line">{t.description}</p>}
        {t.labor.length > 0 && (
          <div className="p-4">
            <h2 className="label">Labor</h2>
            {t.labor.map((l, i) => (
              <div key={i} className="flex justify-between py-1">
                <span>{num(l.workers)} × {l.description}</span>
                <span className="tabular-nums text-muted">
                  {[l.reg_hours && `${num(l.reg_hours)} reg`, l.ot_hours && `${num(l.ot_hours)} OT`, l.dt_hours && `${num(l.dt_hours)} DT`].filter(Boolean).join(", ")} hrs each
                </span>
              </div>
            ))}
            <p className="mt-1 text-right text-xs text-muted">Total {num(t.labor.reduce((s, l) => s + laborLineHours(l), 0))} man-hours</p>
          </div>
        )}
        {t.materials.length > 0 && (
          <div className="p-4">
            <h2 className="label">Materials</h2>
            {t.materials.map((m, i) => (
              <div key={i} className="flex justify-between gap-4 py-1"><span>{m.description}</span><span className="shrink-0 tabular-nums text-muted">{num(m.quantity)} {m.unit}</span></div>
            ))}
          </div>
        )}
        {t.equipment.length > 0 && (
          <div className="p-4">
            <h2 className="label">Equipment</h2>
            {t.equipment.map((e, i) => (
              <div key={i} className="flex justify-between gap-4 py-1"><span>{e.description}</span><span className="shrink-0 tabular-nums text-muted">{num(e.quantity)} {e.unit}</span></div>
            ))}
          </div>
        )}
      </div>

      <div className="card p-4">
        <p className="mb-4 text-sm">
          By signing, I confirm the labor, materials and equipment above were used on this project at the direction of{" "}
          <strong>{t.project.gc_name || "the general contractor"}</strong> for work outside the original contract. Pricing will follow on a change order.
        </p>
        <SignaturePad ticketId={t.id} defaultName={t.project.gc_contact_name} />
      </div>
    </div>
  );
}
