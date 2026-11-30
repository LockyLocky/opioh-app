import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, lienDeadlines, nextDeadline, type LienInfo } from "./lien.ts";

const base: LienInfo = {
  id: "x", project_id: "p", owner_name: "", owner_address: "", apn: "", residential: false, direct_with_owner: false,
  first_furnished: "2026-09-01", last_furnished: null, completion_date: null, noc_recorded: null, nrl_delivered: null, lien_recorded: null, paid_in_full: false,
};
const get = (l: LienInfo, key: string, today = "2026-09-20") => lienDeadlines(l, today).find((d) => d.key === key)!;

test("notice of right to lien is due 31 days after first work", () => {
  const d = get(base, "nrl");
  assert.equal(d.due, "2026-10-02");
  assert.equal(d.state, "soon");
  assert.equal(d.daysLeft, 12);
  assert.equal(get(base, "nrl", "2026-10-05").state, "overdue");
  assert.equal(get({ ...base, nrl_delivered: "2026-09-15" }, "nrl").state, "done");
  assert.match(get({ ...base, nrl_delivered: "2026-10-15" }, "nrl").detail, /isn't lienable/);
  assert.equal(get({ ...base, direct_with_owner: true }, "nrl").state, "na");
});

test("lien deadline: 90 days after the later of completion and last work, or 40 days after a notice of completion", () => {
  assert.equal(get({ ...base, last_furnished: "2026-11-10" }, "lien").due, "2027-02-08");
  assert.equal(get({ ...base, last_furnished: "2026-11-10", completion_date: "2026-11-20" }, "lien").due, "2027-02-18");
  assert.equal(get({ ...base, last_furnished: "2026-11-10", noc_recorded: "2026-11-25" }, "lien").due, "2027-01-04");
  assert.equal(get(base, "lien").state, "unknown");
  assert.equal(get({ ...base, paid_in_full: true }, "lien").state, "na");
});

test("residential adds a 15-day notice of intent; recorded liens must be enforced in 6 months", () => {
  const ds = lienDeadlines({ ...base, residential: true, last_furnished: "2026-11-10" }, "2026-12-01");
  assert.equal(ds.find((d) => d.key === "intent")!.due, "2027-01-24");
  const rec = get({ ...base, last_furnished: "2026-11-10", lien_recorded: "2026-12-15" }, "enforce", "2027-01-01");
  assert.equal(rec.due, "2027-06-15");
  assert.equal(addMonths("2026-08-31", 6), "2027-02-28");
});

test("next deadline is the most urgent open one", () => {
  const ds = lienDeadlines({ ...base, last_furnished: "2026-11-10" }, "2026-09-20");
  assert.equal(nextDeadline(ds)!.key, "nrl");
});

test("work dates fall back to daily reports when not entered", async () => {
  const { buildProjectLien } = await import("./lien-store.ts");
  const reports = [
    { id: "a", project_id: "p", report_date: "2026-09-03" },
    { id: "b", project_id: "p", report_date: "2026-10-15" },
    { id: "c", project_id: "other", report_date: "2026-01-01" },
  ];
  const l = buildProjectLien("p", null, null, reports, "2026-10-20");
  assert.equal(l.effective.first_furnished, "2026-09-03");
  assert.equal(l.effective.last_furnished, "2026-10-15");
  assert.deepEqual(l.fromReports, { first: true, last: true });
  const nrl = l.deadlines.find((d) => d.key === "nrl")!;
  assert.equal(nrl.due, "2026-10-04");
  assert.equal(nrl.state, "overdue");
  assert.match(nrl.detail, /Late, but send it now/);
  assert.equal(l.deadlines.find((d) => d.key === "lien")!.due, "2027-01-13");
});
