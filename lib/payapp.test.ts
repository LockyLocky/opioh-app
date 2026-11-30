import { test } from "node:test";
import assert from "node:assert/strict";
import { changeOrdersToFold, computeProject, monthEnd, type PayApp, type PayAppLine, type SovLine } from "./payapp.ts";

const sov: SovLine[] = [
  { id: "a", position: 0, item_no: "1", description: "Rough-in", scheduled_value: 60000, ticket_id: null },
  { id: "b", position: 1, item_no: "2", description: "Trim", scheduled_value: 40000, ticket_id: null },
  { id: "co1", position: 2, item_no: "CO-001", description: "Added receptacles", scheduled_value: 3000, ticket_id: "t1" },
];
const app = (id: string, number: number, retainage_pct = 5): PayApp => ({
  id, project_id: "p", number, period_to: "2026-10-31", application_date: "2026-10-25", status: "submitted", retainage_pct, notes: "", submitted_at: null, paid_at: null, amount_paid: null,
});
const line = (pay_app_id: string, sov_line_id: string, this_period: number, stored = 0): PayAppLine => ({ id: pay_app_id + sov_line_id, pay_app_id, sov_line_id, this_period, stored });

test("G702 math across two applications with a change order and stored material", () => {
  const apps = [app("1", 1), app("2", 2)];
  const lines = [
    line("1", "a", 30000), line("1", "b", 0, 5000),
    line("2", "a", 18000), line("2", "b", 10000, 2000), line("2", "co1", 3000),
  ];
  const [one, two] = computeProject(100000, sov.slice(0, 2).concat(sov[2]), apps, lines);
  assert.equal(one.completedToDate, 35000);
  assert.equal(one.retainage, 1750);
  assert.equal(one.earnedLessRetainage, 33250);
  assert.equal(one.currentDue, 33250);
  assert.equal(one.contractToDate, 100000); // CO not on app 1
  assert.equal(one.lines.length, 2);

  assert.equal(two.changeOrders, 3000);
  assert.equal(two.coThisPeriod, 3000);
  assert.equal(two.coPrevious, 0);
  assert.equal(two.contractToDate, 103000);
  const a = two.lines.find((l) => l.sov.id === "a")!;
  assert.equal(a.previous, 30000);
  assert.equal(a.completed, 48000);
  assert.equal(a.pct, 0.8);
  const b = two.lines.find((l) => l.sov.id === "b")!;
  assert.equal(b.previous, 0); // stored material isn't "previous work"
  assert.equal(b.completed, 12000);
  assert.equal(two.completedToDate, 63000);
  assert.equal(two.retainage, 3150);
  assert.equal(two.previousCertificates, 33250);
  assert.equal(two.currentDue, 63000 - 3150 - 33250);
  assert.equal(two.balanceToFinish, 103000 - (63000 - 3150));
});

test("final application at 0% retainage releases what was held", () => {
  const apps = [app("1", 1), app("2", 2, 0)];
  const lines = [line("1", "a", 60000), line("1", "b", 40000), line("2", "a", 0), line("2", "b", 0)];
  const [one, two] = computeProject(100000, sov.slice(0, 2), apps, lines);
  assert.equal(one.retainage, 5000);
  assert.equal(two.retainage, 0);
  assert.equal(two.currentDue, 5000);
  assert.equal(two.balanceToFinish, 0);
});

test("folds only approved change orders not already on the schedule", () => {
  const t = [
    { id: "t1", status: "approved", project_id: "p" }, { id: "t2", status: "approved", project_id: "p" },
    { id: "t3", status: "submitted", project_id: "p" }, { id: "t4", status: "billed", project_id: "x" },
  ];
  assert.deepEqual(changeOrdersToFold(t, sov, "p").map((x) => x.id), ["t2"]);
});

test("month end", () => {
  assert.equal(monthEnd("2026-02-10"), "2026-02-28");
  assert.equal(monthEnd("2026-11-30"), "2026-11-30");
});
