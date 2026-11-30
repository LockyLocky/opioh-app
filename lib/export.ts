// Accounting export: turns approved change orders into files QuickBooks, Sage
// and Foundation can import. Pure functions, so they can be tested.

import { priceTicket, laborLineTotal, materialLineTotal, equipmentLineTotal, round2 } from "./pricing.ts";
import { coNo, ticketNo } from "./format.ts";
import type { Ticket } from "./types.ts";

export const FORMATS = {
  qbo: { label: "QuickBooks Online (invoice CSV)", ext: "csv", help: "In QuickBooks Online: gear icon > Import data > Invoices, then upload this file." },
  iif: { label: "QuickBooks Desktop (IIF)", ext: "iif", help: "In QuickBooks Desktop: File > Utilities > Import > IIF Files. Back up your company file first." },
  jobcost: { label: "Sage 100 / Sage 300 CRE / Foundation (CSV)", ext: "csv", help: "One row per change order with job number and cost breakdown. Map the columns once in your AR or billing import, then reuse the mapping." },
  lines: { label: "Line detail (CSV for your accountant)", ext: "csv", help: "Every labor, material and equipment line on each change order, with hours, quantities and rates." },
} as const;
export type ExportFormat = keyof typeof FORMATS;

export type ExportOptions = {
  invoiceDate: string; // YYYY-MM-DD
  termsDays: number;
  arAccount: string;
  incomeAccount: string;
  item: string;
};

export type ExportRow = {
  invoiceNo: string;
  ticketNo: string;
  customer: string;
  project: string;
  jobNumber: string;
  title: string;
  description: string;
  gcReference: string;
  workDate: string;
  approvedDate: string;
  labor: number;
  materials: number;
  materialTax: number;
  equipment: number;
  markup: number;
  total: number;
};

export function toExportRow(t: Ticket): ExportRow {
  const p = priceTicket(t, t);
  return {
    invoiceNo: coNo(t.co_number) || ticketNo(t.number),
    ticketNo: ticketNo(t.number),
    customer: t.project.gc_name || "Unknown GC",
    project: t.project.name,
    jobNumber: t.project.number,
    title: t.title,
    description: t.description,
    gcReference: t.gc_reference,
    workDate: t.work_date,
    approvedDate: (t.approved_at ?? t.billed_at ?? t.submitted_at ?? t.created_at).slice(0, 10),
    labor: p.labor,
    materials: p.materials,
    materialTax: p.materialTax,
    equipment: p.equipment,
    markup: p.markup,
    total: p.total,
  };
}

// ---------- helpers ----------

const addDays = (iso: string, d: number) => {
  d = Number.isFinite(d) ? d : 30;
  const t = new Date(iso + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
const us = (iso: string) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "");
const fix = (n: number) => round2(n).toFixed(2);

// Quotes a CSV cell, and stops spreadsheets from treating text as a formula.
function cell(v: string | number): string {
  if (typeof v === "number") return String(v);
  let s = v.replace(/\r?\n/g, " ").trim();
  if (/^[=+\-@\t]/.test(s)) s = "'" + s;
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const memo = (r: ExportRow) => [r.invoiceNo, r.title, r.gcReference && `GC ref ${r.gcReference}`, `T&M ${r.ticketNo}`].filter(Boolean).join(" - ");

// ---------- formats ----------

// QuickBooks Online "Import invoices" layout. One line per change order.
export function qboCsv(rows: ExportRow[], o: ExportOptions): string {
  return toCsv([
    ["InvoiceNo", "Customer", "InvoiceDate", "DueDate", "Terms", "Memo", "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount", "Service Date"],
    ...rows.map((r) => [
      r.invoiceNo, r.customer, us(o.invoiceDate), us(addDays(o.invoiceDate, o.termsDays)), `Net ${o.termsDays}`,
      `${r.project}${r.jobNumber ? ` (job ${r.jobNumber})` : ""}`, o.item, memo(r), 1, fix(r.total), fix(r.total), us(r.workDate),
    ]),
  ]);
}

// QuickBooks Desktop IIF: one invoice transaction per change order.
export function iif(rows: ExportRow[], o: ExportOptions): string {
  const t = (s: string) => s.replace(/[\t\r\n"]/g, " ").trim();
  const lines = [
    ["!TRNS", "TRNSID", "TRNSTYPE", "DATE", "ACCNT", "NAME", "AMOUNT", "DOCNUM", "MEMO", "TERMS", "DUEDATE"],
    ["!SPL", "SPLID", "TRNSTYPE", "DATE", "ACCNT", "NAME", "AMOUNT", "DOCNUM", "MEMO", "INVITEM", "QNTY", "PRICE"],
    ["!ENDTRNS"],
  ];
  for (const r of rows) {
    lines.push(["TRNS", "", "INVOICE", us(o.invoiceDate), t(o.arAccount), t(r.customer), fix(r.total), t(r.invoiceNo), t(`${r.project} - ${r.title}`), `Net ${o.termsDays}`, us(addDays(o.invoiceDate, o.termsDays))]);
    lines.push(["SPL", "", "INVOICE", us(o.invoiceDate), t(o.incomeAccount), t(r.customer), fix(-r.total), t(r.invoiceNo), t(memo(r)), t(o.item), "-1", fix(r.total)]);
    lines.push(["ENDTRNS"]);
  }
  return lines.map((l) => l.join("\t")).join("\r\n") + "\r\n";
}

// Job-cost style CSV for Sage 100 Contractor, Sage 300 CRE and Foundation.
export function jobCostCsv(rows: ExportRow[], o: ExportOptions): string {
  return toCsv([
    ["Job Number", "Job Name", "Customer", "Invoice Number", "Invoice Date", "Due Date", "Change Order", "Description", "GC Reference", "Work Date", "Approved Date", "Labor", "Material", "Sales Tax", "Equipment", "Markup", "Amount"],
    ...rows.map((r) => [
      r.jobNumber, r.project, r.customer, r.invoiceNo, us(o.invoiceDate), us(addDays(o.invoiceDate, o.termsDays)), r.invoiceNo, r.title, r.gcReference,
      us(r.workDate), us(r.approvedDate), fix(r.labor), fix(r.materials), fix(r.materialTax), fix(r.equipment), fix(r.markup), fix(r.total),
    ]),
  ]);
}

export function lineDetailCsv(tickets: Ticket[]): string {
  const out: (string | number)[][] = [["Change Order", "T&M Ticket", "Job Number", "Project", "Customer", "Work Date", "Type", "Description", "Workers", "Reg Hours", "OT Hours", "DT Hours", "Quantity", "Unit", "Rate / Unit Cost", "Amount"]];
  for (const t of tickets) {
    const head = [coNo(t.co_number) || "", ticketNo(t.number), t.project.number, t.project.name, t.project.gc_name, us(t.work_date)];
    for (const l of t.labor) out.push([...head, "Labor", l.description, l.workers, l.reg_hours, l.ot_hours, l.dt_hours, "", "hr", `${fix(l.reg_rate)}/${fix(l.ot_rate)}/${fix(l.dt_rate)}`, fix(laborLineTotal(l))]);
    for (const m of t.materials) out.push([...head, "Material", m.description, "", "", "", "", m.quantity, m.unit, m.unit_cost === null ? "" : fix(m.unit_cost), fix(materialLineTotal(m))]);
    for (const e of t.equipment) out.push([...head, "Equipment", e.description, "", "", "", "", e.quantity, e.unit, e.rate === null ? "" : fix(e.rate), fix(equipmentLineTotal(e))]);
    const p = priceTicket(t, t);
    if (p.materialTax) out.push([...head, "Sales tax", `Sales tax on materials (${t.material_tax_pct}%)`, "", "", "", "", "", "", "", fix(p.materialTax)]);
    if (p.markup) out.push([...head, "Markup", "Overhead and profit markup", "", "", "", "", "", "", "", fix(p.markup)]);
  }
  return toCsv(out);
}

export function buildExport(format: ExportFormat, tickets: Ticket[], o: ExportOptions): string {
  if (format === "lines") return lineDetailCsv(tickets);
  const rows = tickets.map(toExportRow);
  if (format === "qbo") return qboCsv(rows, o);
  if (format === "iif") return iif(rows, o);
  return jobCostCsv(rows, o);
}
