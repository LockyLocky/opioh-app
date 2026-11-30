// GC follow-up reminders: when the next one is due, and what it says. Pure, so it can be tested.

import { coNo, money, shortDate, ticketNo } from "./format.ts";
import type { Company, ReminderLog } from "./types.ts";

const DAY = 86_400_000;

export type ReminderSettings = Pick<Company, "reminders_enabled" | "reminder_first_days" | "reminder_repeat_days" | "reminder_max">;
type TicketLike = { status: string; submitted_at: string | null; reminders_paused: boolean };

export type ReminderPlan =
  | { due: true; count: number }
  | { due: false; count: number; nextAt: string | null; why: string };

// Decides whether a change order that is waiting on the GC should get a follow-up now.
export function planReminder(t: TicketLike, history: Pick<ReminderLog, "sent_at" | "status">[], s: ReminderSettings, now = Date.now()): ReminderPlan {
  const sent = history.filter((h) => h.status === "sent").map((h) => new Date(h.sent_at).getTime()).sort((a, b) => a - b);
  const count = sent.length;
  if (t.status !== "submitted" || !t.submitted_at) return { due: false, count, nextAt: null, why: "Only change orders waiting on GC approval get follow-ups." };
  if (!s.reminders_enabled) return { due: false, count, nextAt: null, why: "Automatic follow-ups are turned off in Settings." };
  if (t.reminders_paused) return { due: false, count, nextAt: null, why: "Paused for this change order." };
  const max = Math.max(1, Math.round(s.reminder_max || 1));
  if (count >= max) return { due: false, count, nextAt: null, why: `All ${max} follow-ups have been sent. Time for a phone call.` };
  const last = sent[count - 1];
  const next = last !== undefined
    ? last + Math.max(1, s.reminder_repeat_days || 1) * DAY
    : new Date(t.submitted_at).getTime() + Math.max(1, s.reminder_first_days || 1) * DAY;
  // Never send two in one day, even if settings change.
  const tooSoon = last !== undefined && now - last < 20 * 3_600_000;
  if (now >= next && !tooSoon) return { due: true, count };
  return { due: false, count, nextAt: new Date(Math.max(next, now)).toISOString(), why: "" };
}

export type ReminderEmail = { subject: string; text: string; html: string };

type EmailTicket = {
  number: number; co_number: number | null; title: string; work_date: string; submitted_at: string | null;
  total: number; gc_reference: string;
  project: { name: string; number: string; gc_contact_name: string };
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// The follow-up email. Polite and short; the change order PDF is attached.
export function buildReminderEmail(t: EmailTicket, c: Pick<Company, "name" | "phone">, followUpNumber: number, now = Date.now()): ReminderEmail {
  const co = coNo(t.co_number) || ticketNo(t.number);
  const days = t.submitted_at ? Math.max(0, Math.floor((now - new Date(t.submitted_at).getTime()) / DAY)) : 0;
  const first = t.project.gc_contact_name.trim().split(/\s+/)[0] || "there";
  const subject = `${followUpNumber > 1 ? "Following up again" : "Following up"}: ${co} ${t.title} (${t.project.name})`;
  const ask = followUpNumber > 1
    ? "We haven't seen this one come back yet. Could you let us know where it stands, or if anything is holding it up?"
    : "Could you let us know when we can expect it back, or if you need anything else from us to approve it?";
  const facts: [string, string][] = [
    ["Change order", co],
    ["Project", t.project.name + (t.project.number ? ` (our job ${t.project.number})` : "")],
    ["Work", `${t.title}, done ${shortDate(t.work_date)} on signed T&M ticket ${ticketNo(t.number)}`],
    ...(t.gc_reference ? [["Your reference", t.gc_reference] as [string, string]] : []),
    ["Sent to you", `${shortDate(t.submitted_at)} (${days} day${days === 1 ? "" : "s"} ago)`],
    ["Amount", money(t.total)],
  ];
  const sig = [c.name, c.phone].filter(Boolean).join("\n");
  const text = `Hi ${first},\n\nWe sent you ${co} on ${shortDate(t.submitted_at)} and it's still waiting on approval. ${ask}\n\n${facts.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nThe change order is attached again for convenience. Just reply to this email with any questions.\n\nThanks,\n${sig}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px 16px;background:#f6f7f8;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14171f;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e5e8;border-radius:12px;"><tr><td style="padding:24px 28px;font-size:15px;line-height:1.5;">
<p style="margin:0 0 14px 0;">Hi ${esc(first)},</p>
<p style="margin:0 0 14px 0;">We sent you <b>${esc(co)}</b> on ${esc(shortDate(t.submitted_at))} and it's still waiting on approval. ${esc(ask)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px 0;font-size:14px;">${facts.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#5f6672;white-space:nowrap;vertical-align:top;">${esc(k)}</td><td style="padding:3px 0;">${esc(v)}</td></tr>`).join("")}</table>
<p style="margin:0 0 14px 0;">The change order is attached again for convenience. Just reply to this email with any questions.</p>
<p style="margin:0;">Thanks,<br>${sig.split("\n").map(esc).join("<br>")}</p>
</td></tr></table>
<p style="max-width:560px;margin:12px auto 0 auto;font-size:12px;color:#8a9099;text-align:center;">Sent for ${esc(c.name)} by Opioh.</p>
</body></html>`;
  return { subject, text, html };
}
