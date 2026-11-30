import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReminderEmail, planReminder } from "./reminders.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-11-30T16:00:00Z");
const daysAgo = (d: number) => new Date(now - d * DAY).toISOString();
const settings = { reminders_enabled: true, reminder_first_days: 7, reminder_repeat_days: 5, reminder_max: 3 };
const waiting = (d: number) => ({ status: "submitted", submitted_at: daysAgo(d), reminders_paused: false });
const sent = (d: number) => ({ sent_at: daysAgo(d), status: "sent" as const });

test("first follow-up waits the configured days after sending", () => {
  assert.equal(planReminder(waiting(6), [], settings, now).due, false);
  assert.equal(planReminder(waiting(7), [], settings, now).due, true);
});

test("later follow-ups use the repeat interval and stop at the max", () => {
  assert.equal(planReminder(waiting(20), [sent(13), sent(4)], settings, now).due, false);
  assert.equal(planReminder(waiting(20), [sent(13), sent(5)], settings, now).due, true);
  const done = planReminder(waiting(30), [sent(20), sent(15), sent(10)], settings, now);
  assert.equal(done.due, false);
  assert.match(done.due ? "" : done.why, /All 3/);
});

test("failed sends don't count, paused and other stages never send", () => {
  assert.equal(planReminder(waiting(10), [{ sent_at: daysAgo(1), status: "failed" }], settings, now).due, true);
  assert.equal(planReminder({ ...waiting(10), reminders_paused: true }, [], settings, now).due, false);
  assert.equal(planReminder({ ...waiting(10), status: "approved" }, [], settings, now).due, false);
  assert.equal(planReminder(waiting(10), [], { ...settings, reminders_enabled: false }, now).due, false);
});

test("never two in one day", () => {
  assert.equal(planReminder(waiting(30), [sent(0.5)], { ...settings, reminder_repeat_days: 0 }, now).due, false);
});

test("email names the change order, amount and days waiting", () => {
  const e = buildReminderEmail(
    { number: 1005, co_number: 5, title: "Fire caulk <penetrations>", work_date: "2026-11-04", submitted_at: daysAgo(24), total: 1873.5, gc_reference: "", project: { name: "Midtown Lofts", number: "24-131", gc_contact_name: "Priya Shah" } },
    { name: "Sierra Peak Electric", phone: "(775) 555-0142" }, 1, now);
  assert.match(e.subject, /^Following up: CO-005/);
  assert.match(e.text, /Hi Priya/);
  assert.match(e.text, /\$1,873\.50/);
  assert.match(e.text, /24 days ago/);
  assert.ok(e.html.includes("&lt;penetrations&gt;"));
});
