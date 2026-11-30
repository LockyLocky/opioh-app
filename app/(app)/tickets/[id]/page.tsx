import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext, isAdmin } from "@/lib/db";
import { deletePhoto, deleteTicket, sendReminderNow, setRemindersPaused, setTicketStatus } from "../actions";
import { ActionForm } from "@/components/ActionForm";
import { planReminder } from "@/lib/reminders";
import { StatusBadge } from "@/components/StatusBadge";
import { PhotoUploader } from "@/components/PhotoUploader";
import { coNo, daysSince, money, num, shortDate, ticketNo } from "@/lib/format";
import { equipmentLineTotal, laborLineTotal, materialLineTotal, priceTicket } from "@/lib/pricing";
import { NEXT_STEP, PREV_STATUS, STAGE_LABEL } from "@/lib/stages";
import { listContractsSafe } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";
import type { Company, ReminderLog, Status, Ticket } from "@/lib/types";

export const metadata = { title: "Ticket" };

export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; signed?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { session, repo } = await getContext();
  const t = await repo.getTicket(id);
  if (!t) notFound();
  const admin = isAdmin(session);
  const price = priceTicket(t, t);
  const next = NEXT_STEP[t.status];
  const prev = PREV_STATUS[t.status];
  const canEdit = t.status === "draft" || (admin && (t.status === "signed" || t.status === "submitted"));
  const reminders = admin ? await repo.list<ReminderLog>("ticket_reminders", { ticket_id: t.id }, "sent_at") : [];
  // Where this change order puts the contract sum (owners and admins only: it's prices).
  let sum: { id: string; no: string; original: number; before: number } | null = null;
  if (admin && t.status !== "draft") {
    const [contracts, all] = await Promise.all([listContractsSafe(repo), repo.listTickets()]);
    const k = contracts.find((c) => c.project_id === t.project_id && c.status === "accepted");
    if (k) {
      const others = all.filter((x) => x.project_id === t.project_id && x.id !== t.id && (x.status === "approved" || x.status === "billed") && (x.co_number ?? 0) < (t.co_number ?? Infinity));
      sum = { id: k.id, no: contractNo(k.number), original: k.contract_amount, before: others.reduce((s, x) => s + x.total, 0) };
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {sp.signed && <Banner>Signed. {admin ? "Check the prices below, then send the change order." : "The office will price it and send the change order."}</Banner>}
      {sp.saved && !sp.signed && <Banner>Saved.</Banner>}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{ticketNo(t.number)}</span>
            {t.co_number !== null && <span className="font-semibold text-ink">{coNo(t.co_number)}</span>}
            <StatusBadge status={t.status} />
            {t.needs_pricing && <span className="badge bg-warn-soft text-warn">Needs price</span>}
          </div>
          <h1 className="h1">{t.title}</h1>
          <p className="text-sm text-muted">
            <Link href={`/projects#${t.project.id}`} className="hover:text-ink">{t.project.name}</Link> · {t.project.gc_name} · Work on {shortDate(t.work_date)}
            {t.gc_reference && <> · {t.gc_reference}</>}
          </p>
        </div>
        {admin && <p className="text-2xl font-bold tabular-nums">{money(price.total)}</p>}
      </div>

      {sum && (
        <p className="rounded-lg bg-paper px-3 py-2 text-sm text-muted">
          <Link href={`/contracts/${sum.id}`} className="font-semibold text-ink hover:text-brand">Contract {sum.no}</Link>: original {money(sum.original)}
          {sum.before > 0 && <> + earlier change orders {money(sum.before)}</>} + this one {money(price.total)} = <b className="text-ink">{money(sum.original + sum.before + price.total)}</b>
        </p>
      )}

      {/* Main next step, big on a phone */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {t.status === "draft" && (
          <Link href={`/tickets/${t.id}/sign`} className="btn-primary col-span-2 py-3 text-base">Get GC signature</Link>
        )}
        {admin && next && (
          <>
            <form action={setTicketStatus} className="col-span-2">
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="status" value={next.to} />
              <button className="btn-primary w-full py-3 text-base sm:py-2.5 sm:text-sm" disabled={next.to === "submitted" && t.needs_pricing} title={t.needs_pricing ? "Price every line first" : undefined}>
                {next.label}
              </button>
            </form>
          </>
        )}
        {admin && t.status !== "draft" && (
          <a href={`/tickets/${t.id}/pdf`} target="_blank" className="btn-secondary">Change order PDF</a>
        )}
        {admin && (t.status === "signed" || t.status === "submitted") && t.project.gc_contact_email && <EmailLink t={t} total={price.total} />}
        {canEdit && <Link href={`/tickets/${t.id}/edit`} className="btn-secondary">{t.status === "draft" ? "Edit" : "Edit prices"}</Link>}
      </div>
      {admin && t.status === "signed" && t.needs_pricing && (
        <p className="text-sm text-warn">Some lines have no price yet. Use “Edit prices” before sending.</p>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {t.description && <div className="card p-4 text-sm whitespace-pre-line sm:p-5">{t.description}</div>}

          <div className="card overflow-hidden">
            <LineTable title="Labor" show={t.labor.length > 0} admin={admin}
              head={["", "Workers", "Reg", "OT", "DT"]}
              rows={t.labor.map((l) => ({ cells: [l.description, num(l.workers), num(l.reg_hours), num(l.ot_hours), num(l.dt_hours)], amount: laborLineTotal(l), note: admin ? `${money(l.reg_rate)} / ${money(l.ot_rate)} / ${money(l.dt_rate)} per hr` : undefined }))}
              subtotal={price.labor} />
            <LineTable title="Materials" show={t.materials.length > 0} admin={admin}
              head={["", "Qty", "Unit"]}
              rows={t.materials.map((m) => ({ cells: [m.description, num(m.quantity), m.unit], amount: m.unit_cost === null ? null : materialLineTotal(m), note: admin && m.unit_cost !== null ? `${money(m.unit_cost)} / ${m.unit}` : undefined }))}
              subtotal={price.materials} />
            <LineTable title="Equipment" show={t.equipment.length > 0} admin={admin}
              head={["", "Qty", "Unit"]}
              rows={t.equipment.map((e) => ({ cells: [e.description, num(e.quantity), e.unit], amount: e.rate === null ? null : equipmentLineTotal(e), note: admin && e.rate !== null ? `${money(e.rate)} / ${e.unit}` : undefined }))}
              subtotal={price.equipment} />
            {admin && (
              <div className="space-y-1 bg-paper/60 p-4 text-sm sm:px-5">
                <Sum k="Cost (labor, materials, equipment)" v={price.labor + price.materials + price.equipment} />
                <Sum k={`Sales tax on materials (${num(t.material_tax_pct)}%)`} v={price.materialTax} />
                <Sum k={`Labor markup (${num(t.labor_markup_pct)}%)`} v={price.laborMarkup} />
                <Sum k={`Materials markup (${num(t.material_markup_pct)}%)`} v={price.materialMarkup} />
                <Sum k={`Equipment markup (${num(t.equipment_markup_pct)}%)`} v={price.equipmentMarkup} />
                <div className="flex justify-between border-t border-line pt-2 text-base font-bold"><span>Total</span><span className="tabular-nums">{money(price.total)}</span></div>
              </div>
            )}
          </div>

          <div className="card p-4 sm:p-5">
            <h2 className="mb-3 font-bold">Photos</h2>
            {t.photos.length > 0 && (
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {t.photos.map((p) => (
                  <figure key={p.id} className="overflow-hidden rounded-lg border border-line">
                    <a href={p.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.caption || "Ticket photo"} className="aspect-[4/3] w-full object-cover" />
                    </a>
                    <figcaption className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-muted">
                      <span className="truncate">{p.caption}</span>
                      <form action={deletePhoto}>
                        <input type="hidden" name="id" value={t.id} /><input type="hidden" name="photo_id" value={p.id} />
                        <button className="text-bad">Remove</button>
                      </form>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            <PhotoUploader ticketId={t.id} />
            <p className="mt-2 text-xs text-muted">Snap the paper ticket if the GC signed on paper, plus before and after shots.</p>
          </div>
        </div>

        <div className="space-y-5">
          <div className="card p-4 sm:p-5">
            <h2 className="mb-3 font-bold">GC signature</h2>
            {t.gc_signature ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.gc_signature} alt={`Signature of ${t.gc_signer_name}`} className="w-full rounded border border-line bg-white" />
                <p className="mt-2 text-sm">{t.gc_signer_name}</p>
                <p className="text-xs text-muted">Signed {shortDate(t.signed_at)}</p>
              </>
            ) : (
              <p className="text-sm text-muted">Not signed yet.</p>
            )}
          </div>

          {admin && (t.status === "submitted" || reminders.length > 0) && <FollowUps t={t} reminders={reminders} company={session.company} />}

          <div className="card p-4 sm:p-5">
            <h2 className="mb-3 font-bold">History</h2>
            <Timeline t={t} />
            {admin && prev && (
              <form action={setTicketStatus} className="mt-4">
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="status" value={prev} />
                <button className="text-sm text-muted underline hover:text-ink">
                  Move back to “{STAGE_LABEL[prev]}”{prev === "draft" ? " (clears the signature)" : ""}
                </button>
              </form>
            )}
          </div>

          <div className="card p-4 text-sm sm:p-5">
            <h2 className="mb-2 font-bold">GC contact</h2>
            <p>{t.project.gc_name}</p>
            {t.project.gc_contact_name && <p className="text-muted">{t.project.gc_contact_name}</p>}
            {t.project.gc_contact_email && <a className="text-brand" href={`mailto:${t.project.gc_contact_email}`}>{t.project.gc_contact_email}</a>}
            <p className="mt-3 text-xs text-muted">Logged by {t.created_by_name || "unknown"} on {shortDate(t.created_at)}</p>
          </div>

          {admin && (
            <form action={deleteTicket}>
              <input type="hidden" name="id" value={t.id} />
              <button className="text-sm text-bad hover:underline">Delete this ticket</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">{children}</p>;
}

function Sum({ k, v }: { k: string; v: number }) {
  if (!v) return null;
  return <div className="flex justify-between text-muted"><span>{k}</span><span className="tabular-nums">{money(v)}</span></div>;
}

function LineTable({ title, show, head, rows, subtotal, admin }: {
  title: string; show: boolean; head: string[]; admin: boolean;
  rows: { cells: string[]; amount: number | null; note?: string }[]; subtotal: number;
}) {
  if (!show) return null;
  return (
    <div className="border-b border-line p-4 sm:px-5">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="font-bold">{title}</h2>
        {admin && <span className="text-sm font-semibold tabular-nums text-muted">{money(subtotal)}</span>}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            {head.map((h, i) => <th key={i} className={`pb-1 font-medium ${i > 0 ? "pl-3 text-right" : ""}`}>{h}</th>)}
            {admin && <th className="pb-1 pl-3 text-right font-medium">Amount</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line/70 align-top">
              {r.cells.map((c, j) => (
                <td key={j} className={`py-1.5 ${j > 0 ? "pl-3 text-right tabular-nums whitespace-nowrap" : ""}`}>
                  {c}
                  {j === 0 && r.note && <span className="block text-xs text-muted">{r.note}</span>}
                </td>
              ))}
              {admin && <td className="py-1.5 pl-3 text-right tabular-nums whitespace-nowrap">{r.amount === null ? <span className="text-warn">No price</span> : money(r.amount)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Timeline({ t }: { t: Ticket }) {
  const steps: { s: Status; at: string | null; label: string }[] = [
    { s: "draft", at: t.created_at, label: "Ticket started" },
    { s: "signed", at: t.signed_at, label: "Signed by GC" },
    { s: "submitted", at: t.submitted_at, label: "Change order sent" },
    { s: "approved", at: t.approved_at, label: "Approved by GC" },
    { s: "billed", at: t.billed_at, label: "Billed" },
  ];
  return (
    <ol className="space-y-3 text-sm">
      {steps.map((st, i) => {
        const nextAt = steps.slice(i + 1).find((x) => x.at)?.at ?? null;
        const done = !!st.at;
        const waited = done ? (nextAt ? Math.round((new Date(nextAt).getTime() - new Date(st.at!).getTime()) / 86_400_000) : daysSince(st.at)) : null;
        return (
          <li key={st.s} className="flex gap-3">
            <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${done ? "bg-brand" : "border-2 border-line"}`} />
            <div className="flex-1">
              <p className={done ? "font-medium" : "text-muted"}>{st.label}</p>
              {done && (
                <p className="text-xs text-muted">
                  {shortDate(st.at)}
                  {st.s !== "billed" && waited !== null && <> · {nextAt ? `${waited} day${waited === 1 ? "" : "s"} to next step` : `waiting ${waited} day${waited === 1 ? "" : "s"}`}</>}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FollowUps({ t, reminders, company }: { t: Ticket; reminders: ReminderLog[]; company: Company }) {
  const plan = planReminder(t, reminders, company);
  return (
    <div className="card p-4 sm:p-5">
      <h2 className="mb-1 font-bold">GC follow-ups</h2>
      {t.status === "submitted" && (
        <p className="mb-3 text-sm text-muted">
          {plan.due ? "A follow-up goes out with the next morning run." : plan.nextAt ? <>Next automatic follow-up: <b className="text-ink">{shortDate(plan.nextAt)}</b></> : plan.why}
        </p>
      )}
      {reminders.length > 0 && (
        <ul className="mb-3 space-y-1.5 text-sm">
          {reminders.map((r) => (
            <li key={r.id} className="flex gap-2">
              <span className={r.status === "sent" ? "text-brand" : "text-bad"}>{r.status === "sent" ? "✓" : "✕"}</span>
              <span>
                {shortDate(r.sent_at)} · {r.kind === "auto" ? "Automatic" : "Sent by hand"} to {r.to_email}
                {r.detail && <span className="block text-xs text-muted">{r.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {t.status === "submitted" && (
        <>
          {t.project.gc_contact_email ? (
            <ActionForm action={sendReminderNow} submitLabel="Email a follow-up now" className="space-y-2">
              <input type="hidden" name="id" value={t.id} />
            </ActionForm>
          ) : (
            <p className="text-sm text-warn">Add the GC contact&apos;s email on the project to send follow-ups.</p>
          )}
          <form action={setRemindersPaused} className="mt-3">
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="paused" value={t.reminders_paused ? "0" : "1"} />
            <button className="text-sm text-muted underline hover:text-ink">{t.reminders_paused ? "Turn automatic follow-ups back on" : "Pause automatic follow-ups for this one"}</button>
          </form>
        </>
      )}
    </div>
  );
}

function EmailLink({ t, total }: { t: Ticket; total: number }) {
  const subject = `${coNo(t.co_number)}: ${t.title} (${t.project.name})`;
  const body = `Hi ${t.project.gc_contact_name.split(" ")[0] || "there"},\n\nAttached is ${coNo(t.co_number)} for ${t.title.toLowerCase()} on ${t.project.name}, based on signed T&M ticket ${ticketNo(t.number)} from ${shortDate(t.work_date)}. Total: ${money(total)}.\n\nPlease sign and return, or reply with any questions.\n\nThanks`;
  return (
    <a className="btn-secondary" href={`mailto:${t.project.gc_contact_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>
      Email GC
    </a>
  );
}
