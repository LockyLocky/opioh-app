import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { equipmentLineTotal, laborLineTotal, materialLineTotal, priceTicket } from "./pricing.ts";
import { coNo, money, num, shortDate, ticketNo } from "./format.ts";
import type { Company, Ticket } from "./types.ts";

// Builds the change order PDF that goes to the GC.

const W = 612, H = 792, M = 48; // US Letter, 2/3 inch margins
const ink = rgb(0.1, 0.11, 0.14);
const gray = rgb(0.42, 0.44, 0.48);
const line = rgb(0.85, 0.86, 0.88);
const accent = rgb(0.09, 0.4, 0.27);

// The built-in PDF fonts only know basic Western characters.
const clean = (s: string) =>
  (s ?? "")
    .replace(/[‘’]/g, "'").replace(/[“”″]/g, '"').replace(/[–—]/g, "-")
    .replace(/…/g, "...").replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, "");

// The job's contract sum before this change order, when the job has an accepted contract.
export type ContractSumLine = { no: string; original: number; before: number };

export async function buildChangeOrderPdf(t: Ticket, c: Company, sum?: ContractSumLine | null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${coNo(t.co_number) || ticketNo(t.number)} ${t.title}`);
  doc.setAuthor(c.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const price = priceTicket(t, t);

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(clean(s), { x, y: yy, size: o.size ?? 9.5, font: o.f ?? font, color: o.color ?? ink });
  const right = (s: string, xr: number, yy: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) => {
    const f = o.f ?? font, size = o.size ?? 9.5;
    text(s, xr - f.widthOfTextAtSize(clean(s), size), yy, o);
  };
  const wrap = (s: string, width: number, f = font, size = 9.5) => {
    const out: string[] = [];
    for (const para of clean(s).split("\n")) {
      let cur = "";
      for (const w of para.split(/\s+/)) {
        const tryLine = cur ? cur + " " + w : w;
        if (f.widthOfTextAtSize(tryLine, size) > width && cur) { out.push(cur); cur = w; } else cur = tryLine;
      }
      out.push(cur);
    }
    return out;
  };
  const ensure = (need: number) => {
    if (y - need < M + 20) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const hr = (yy: number, color = line) => page.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness: 0.75, color });

  // Header: the subcontractor
  text(c.name, M, y - 4, { size: 16, f: bold });
  const contact = [c.address, c.phone, c.license_no].filter(Boolean).join("   |   ");
  text(contact, M, y - 20, { size: 8.5, color: gray });
  right("CHANGE ORDER REQUEST", W - M, y - 4, { size: 12, f: bold, color: accent });
  right(coNo(t.co_number) || "Draft", W - M, y - 20, { size: 11, f: bold });
  y -= 34;
  hr(y);
  y -= 18;

  // To / Project / Reference blocks
  const col = (title: string, rows: string[], x: number) => {
    text(title.toUpperCase(), x, y, { size: 7.5, f: bold, color: gray });
    rows.filter(Boolean).forEach((r, i) => text(r, x, y - 13 - i * 12, { size: 9 }));
  };
  const p = t.project;
  col("To", [p.gc_name, p.gc_contact_name ? "Attn: " + p.gc_contact_name : "", p.gc_contact_email], M);
  col("Project", [p.name, p.number ? "Job # " + p.number : "", p.address], M + 180);
  col("Reference", [
    "Date: " + shortDate(new Date().toISOString()),
    "T&M ticket: " + ticketNo(t.number),
    "Work date: " + shortDate(t.work_date),
    t.gc_reference ? "GC ref: " + t.gc_reference : "",
  ], M + 380);
  y -= 70;

  // Scope
  text(t.title, M, y, { size: 11, f: bold });
  y -= 14;
  for (const l of wrap(t.description, W - 2 * M)) { ensure(14); text(l, M, y); y -= 12.5; }
  y -= 10;

  // Tables
  type Col = { label: string; x: number; align?: "right" };
  const table = (title: string, cols: Col[], rows: string[][], subtotal: number) => {
    if (!rows.length) return;
    ensure(40 + rows.length * 14);
    page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 16, color: rgb(0.95, 0.96, 0.96) });
    text(title.toUpperCase(), M + 4, y, { size: 8, f: bold });
    cols.forEach((cl) => (cl.align === "right" ? right(cl.label, cl.x, y, { size: 7.5, color: gray }) : text(cl.label, cl.x, y, { size: 7.5, color: gray })));
    y -= 16;
    for (const r of rows) {
      ensure(14);
      cols.forEach((cl, i) => {
        const v = i === 0 ? wrap(r[i], cols[1].x - cl.x - 10, font, 9)[0] : r[i];
        if (cl.align === "right") right(v, cl.x, y, { size: 9 }); else text(v, cl.x, y, { size: 9 });
      });
      y -= 13;
    }
    hr(y + 6);
    right(money(subtotal), W - M, y - 5, { size: 9, f: bold });
    right(title + " subtotal", W - M - 90, y - 5, { size: 8.5, color: gray });
    y -= 24;
  };
  const R = W - M;
  table("Labor",
    [{ label: "", x: M + 4 }, { label: "Workers", x: 300, align: "right" }, { label: "Reg hrs", x: 350, align: "right" }, { label: "OT hrs", x: 395, align: "right" }, { label: "DT hrs", x: 440, align: "right" }, { label: "Rate (reg/OT/DT)", x: 510, align: "right" }, { label: "Amount", x: R, align: "right" }],
    t.labor.map((l) => [l.description, num(l.workers), num(l.reg_hours), num(l.ot_hours), num(l.dt_hours), `${num(l.reg_rate)}/${num(l.ot_rate)}/${num(l.dt_rate)}`, money(laborLineTotal(l))]),
    price.labor);
  table("Materials",
    [{ label: "", x: M + 4 }, { label: "Qty", x: 360, align: "right" }, { label: "Unit", x: 380 }, { label: "Unit cost", x: 480, align: "right" }, { label: "Amount", x: R, align: "right" }],
    t.materials.map((m) => [m.description, num(m.quantity), m.unit, m.unit_cost === null ? "TBD" : money(m.unit_cost), money(materialLineTotal(m))]),
    price.materials);
  table("Equipment",
    [{ label: "", x: M + 4 }, { label: "Qty", x: 360, align: "right" }, { label: "Unit", x: 380 }, { label: "Rate", x: 480, align: "right" }, { label: "Amount", x: R, align: "right" }],
    t.equipment.map((e) => [e.description, num(e.quantity), e.unit, e.rate === null ? "TBD" : money(e.rate), money(equipmentLineTotal(e))]),
    price.equipment);

  // Summary
  const sums: [string, number][] = [
    ["Labor", price.labor],
    [`Labor markup (${num(t.labor_markup_pct)}%)`, price.laborMarkup],
    ["Materials", price.materials],
    [`Sales tax on materials (${num(t.material_tax_pct)}%)`, price.materialTax],
    [`Materials markup (${num(t.material_markup_pct)}%)`, price.materialMarkup],
    ["Equipment", price.equipment],
    [`Equipment markup (${num(t.equipment_markup_pct)}%)`, price.equipmentMarkup],
  ].filter(([, v]) => v !== 0) as [string, number][];
  ensure(sums.length * 13 + 40);
  for (const [k, v] of sums) {
    right(k, R - 100, y, { size: 9, color: gray });
    right(money(v), R, y, { size: 9 });
    y -= 13;
  }
  page.drawLine({ start: { x: R - 250, y: y + 5 }, end: { x: R, y: y + 5 }, thickness: 1, color: ink });
  y -= 10;
  right("TOTAL THIS CHANGE ORDER", R - 100, y, { size: 10, f: bold });
  right(money(price.total), R, y, { size: 12, f: bold, color: accent });
  y -= 30;

  // Contract sum (the familiar G701 summary)
  if (sum) {
    const rows: [string, number][] = [
      [`Original contract sum (${sum.no})`, sum.original],
      ["Net change by previously approved change orders", sum.before],
      ["Contract sum prior to this change order", sum.original + sum.before],
      ["This change order", price.total],
      ["New contract sum including this change order", sum.original + sum.before + price.total],
    ];
    ensure(rows.length * 13 + 20);
    rows.forEach(([k, v], i) => {
      const last = i === rows.length - 1;
      right(k, R - 100, y, { size: 9, color: last ? ink : gray, f: last ? bold : font });
      right(money(v), R, y, { size: 9, f: last ? bold : font });
      y -= 13;
    });
    y -= 17;
  }

  // Signatures
  ensure(130);
  const half = (W - 2 * M - 24) / 2;
  text("T&M TICKET SIGNED IN THE FIELD BY", M, y, { size: 7.5, f: bold, color: gray });
  text("CHANGE ORDER APPROVED BY", M + half + 24, y, { size: 7.5, f: bold, color: gray });
  const sigTop = y - 8;
  if (t.gc_signature?.startsWith("data:image/png;base64,")) {
    try {
      const img = await doc.embedPng(Buffer.from(t.gc_signature.split(",")[1], "base64"));
      const s = img.scaleToFit(half - 20, 52);
      page.drawImage(img, { x: M, y: sigTop - s.height, width: s.width, height: s.height });
    } catch { /* unreadable signature image; leave the space blank */ }
  }
  const sigLine = sigTop - 58;
  page.drawLine({ start: { x: M, y: sigLine }, end: { x: M + half, y: sigLine }, thickness: 0.75, color: ink });
  page.drawLine({ start: { x: M + half + 24, y: sigLine }, end: { x: W - M, y: sigLine }, thickness: 0.75, color: ink });
  text(t.gc_signer_name ? `${t.gc_signer_name}, ${p.gc_name}` : "Not signed", M, sigLine - 12, { size: 8.5 });
  if (t.signed_at) text("Signed " + shortDate(t.signed_at), M, sigLine - 24, { size: 8.5, color: gray });
  text("Name, title and date", M + half + 24, sigLine - 12, { size: 8.5, color: gray });
  y = sigLine - 44;

  // Terms
  if (c.co_terms) {
    for (const l of wrap(c.co_terms, W - 2 * M, font, 8)) { ensure(12); text(l, M, y, { size: 8, color: gray }); y -= 10.5; }
  }

  // Page numbers
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    const s = `${coNo(t.co_number) || ticketNo(t.number)}  |  Page ${i + 1} of ${pages.length}`;
    pg.drawText(s, { x: W - M - font.widthOfTextAtSize(s, 7.5), y: 24, size: 7.5, font, color: gray });
  });

  return doc.save();
}
