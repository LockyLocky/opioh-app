import { test } from "node:test";
import assert from "node:assert/strict";
import { iif, jobCostCsv, qboCsv, toCsv, type ExportRow } from "./export.ts";

const row: ExportRow = {
  invoiceNo: "CO-005", ticketNo: "T-1005", customer: "Tallgrass & Finch Construction", project: "Larkspur Lofts, Phase 2", jobNumber: "24-131",
  title: "Fire caulk penetrations", description: "", gcReference: "", workDate: "2026-11-04", approvedDate: "2026-11-20",
  labor: 1092, materials: 248.5, materialTax: 20.54, equipment: 185, markup: 300.1, total: 1846.14,
};
const opts = { invoiceDate: "2026-11-30", termsDays: 30, arAccount: "Accounts Receivable", incomeAccount: "Construction Income", item: "Change Order" };

test("CSV quotes commas and blocks formulas", () => {
  assert.equal(toCsv([["a,b", "=SUM(A1)", 'say "hi"', 5]]), '"a,b",\'=SUM(A1),"say ""hi""",5\r\n');
});

test("QuickBooks Online CSV has one invoice line with due date from terms", () => {
  const lines = qboCsv([row], opts).trim().split("\r\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^InvoiceNo,Customer,InvoiceDate,DueDate/);
  assert.match(lines[1], /^CO-005,Tallgrass & Finch Construction,11\/30\/2026,12\/30\/2026,Net 30,/);
  assert.match(lines[1], /,1,1846\.14,1846\.14,11\/04\/2026$/);
});

test("IIF invoice balances (TRNS + SPL = 0)", () => {
  const lines = iif([row], opts).trim().split("\r\n");
  assert.equal(lines.length, 6);
  const trns = lines[3].split("\t"), spl = lines[4].split("\t");
  assert.equal(trns[0], "TRNS");
  assert.equal(Number(trns[6]) + Number(spl[6]), 0);
  assert.equal(trns[4], "Accounts Receivable");
  assert.equal(spl[9], "Change Order");
  assert.equal(lines[5], "ENDTRNS");
});

test("job cost CSV carries the job number and breakdown", () => {
  const lines = jobCostCsv([row], opts).trim().split("\r\n");
  assert.match(lines[1], /^24-131,"Larkspur Lofts, Phase 2",Tallgrass & Finch Construction,CO-005/);
  assert.match(lines[1], /,1092\.00,248\.50,20\.54,185\.00,300\.10,1846\.14$/);
});
