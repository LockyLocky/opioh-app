import "server-only";
import { buildChangeOrderPdf } from "./pdf.ts";
import { coContractSum } from "./contracts-store.ts";
import { buildReminderEmail, planReminder } from "./reminders.ts";
import { emailConfigured, sendEmail } from "./email.ts";
import { coNo, ticketNo } from "./format.ts";
import { isDemo } from "./db/index.ts";
import type { Repo } from "./db/repo.ts";
import type { Company, ReminderLog } from "./types.ts";

type Result = { ok: boolean; detail: string };

// Sends one follow-up for a change order and records it on the ticket.
export async function sendReminder(repo: Repo, company: Company, ticketId: string, kind: "auto" | "manual", now = Date.now()): Promise<Result> {
  repo.assertWritable(); // never email a GC from the sample company or a lapsed account
  const t = await repo.getTicket(ticketId);
  if (!t) return { ok: false, detail: "That ticket no longer exists." };
  const to = t.project.gc_contact_email.trim();
  if (!to) return { ok: false, detail: "Add the GC contact's email to the project first." };
  const history = await repo.list<ReminderLog>("ticket_reminders", { ticket_id: t.id });
  const count = history.filter((h) => h.status === "sent").length;
  const log = (status: "sent" | "failed", detail: string) =>
    repo.insert("ticket_reminders", [{ ticket_id: t.id, sent_at: new Date(now).toISOString(), to_email: to, kind, status, detail }]);

  if (isDemo()) {
    await log("sent", "Demo mode: no email was actually sent.");
    return { ok: true, detail: `Demo mode: a follow-up to ${to} was recorded but not sent.` };
  }
  if (!emailConfigured()) return { ok: false, detail: "Email isn't set up yet: add RESEND_API_KEY in Vercel (see README)." };

  const email = buildReminderEmail(t, company, count + 1, now);
  const pdf = await buildChangeOrderPdf(t, company, await coContractSum(repo, t));
  let replyTo = company.reminder_reply_to.trim();
  if (!replyTo) replyTo = (await repo.listMembers()).find((m) => m.role === "owner")?.email ?? "";
  const name = `${coNo(t.co_number) || ticketNo(t.number)} ${t.title}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim();
  const res = await sendEmail({
    fromName: company.name, to, replyTo, subject: email.subject, html: email.html, text: email.text,
    attachments: [{ filename: `${name}.pdf`, content: pdf }],
  });
  if (!res.ok) {
    await log("failed", res.error.slice(0, 300));
    return { ok: false, detail: `The email didn't go out: ${res.error}` };
  }
  await log("sent", "");
  return { ok: true, detail: `Follow-up sent to ${to}.` };
}

// The daily job: every change order waiting on the GC whose follow-up is due.
export async function runDueReminders(repo: Repo, company: Company, now = Date.now()) {
  const out: { ticket: string; ok: boolean; detail: string }[] = [];
  if (!company.reminders_enabled) return out;
  const [tickets, history] = await Promise.all([repo.listTickets(), repo.list<ReminderLog>("ticket_reminders")]);
  for (const t of tickets) {
    if (t.status !== "submitted") continue;
    const plan = planReminder(t, history.filter((h) => h.ticket_id === t.id), company, now);
    if (!plan.due) continue;
    const r = await sendReminder(repo, company, t.id, "auto", now);
    out.push({ ticket: coNo(t.co_number) || ticketNo(t.number), ...r });
  }
  return out;
}
