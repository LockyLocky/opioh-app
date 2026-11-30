import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

// Small helper for the add-on PDFs (daily reports, pay applications, lien
// waivers). Letter size, flowing top to bottom, new page when full.

export const COLORS = {
  ink: rgb(0.1, 0.11, 0.14),
  gray: rgb(0.42, 0.44, 0.48),
  line: rgb(0.85, 0.86, 0.88),
  fill: rgb(0.95, 0.96, 0.96),
  accent: rgb(0.09, 0.4, 0.27),
};

// The built-in PDF fonts only know basic Western characters.
export const clean = (s: string) =>
  (s ?? "")
    .replace(/[‘’]/g, "'").replace(/[“”″]/g, '"').replace(/[–—]/g, "-")
    .replace(/…/g, "...").replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, "");

type TextOpts = { size?: number; bold?: boolean; color?: RGB };
export type Col = { label: string; width: number; align?: "left" | "right" };

export class Pdf {
  doc!: PDFDocument;
  font!: PDFFont;
  boldFont!: PDFFont;
  page!: PDFPage;
  W: number;
  H: number;
  M: number;
  y = 0;

  private constructor(size: [number, number], margin: number) {
    [this.W, this.H] = size;
    this.M = margin;
  }

  static async create(title: string, author: string, opts: { landscape?: boolean; margin?: number } = {}) {
    const p = new Pdf(opts.landscape ? [792, 612] : [612, 792], opts.margin ?? 48);
    p.doc = await PDFDocument.create();
    p.doc.setTitle(clean(title));
    p.doc.setAuthor(clean(author));
    p.font = await p.doc.embedFont(StandardFonts.Helvetica);
    p.boldFont = await p.doc.embedFont(StandardFonts.HelveticaBold);
    p.addPage();
    return p;
  }

  get right() { return this.W - this.M; }
  get width() { return this.W - 2 * this.M; }

  // Pass a size to switch orientation from this page on.
  addPage(orientation?: "portrait" | "landscape") {
    if (orientation) [this.W, this.H] = orientation === "landscape" ? [792, 612] : [612, 792];
    this.page = this.doc.addPage([this.W, this.H]);
    this.y = this.H - this.M;
  }

  ensure(need: number) {
    if (this.y - need < this.M + 16) this.addPage();
  }

  f(o: TextOpts = {}) { return o.bold ? this.boldFont : this.font; }
  widthOf(s: string, o: TextOpts = {}) { return this.f(o).widthOfTextAtSize(clean(s), o.size ?? 9.5); }

  text(s: string, x: number, y: number, o: TextOpts = {}) {
    this.page.drawText(clean(s), { x, y, size: o.size ?? 9.5, font: this.f(o), color: o.color ?? COLORS.ink });
  }
  textRight(s: string, xr: number, y: number, o: TextOpts = {}) {
    this.text(s, xr - this.widthOf(s, o), y, o);
  }
  textCenter(s: string, y: number, o: TextOpts = {}) {
    this.text(s, (this.W - this.widthOf(s, o)) / 2, y, o);
  }

  wrap(s: string, width: number, o: TextOpts = {}) {
    const f = this.f(o), size = o.size ?? 9.5, out: string[] = [];
    for (const para of clean(s).split("\n")) {
      let cur = "";
      for (const w of para.split(/\s+/)) {
        const t = cur ? cur + " " + w : w;
        if (f.widthOfTextAtSize(t, size) > width && cur) { out.push(cur); cur = w; } else cur = t;
      }
      out.push(cur);
    }
    return out;
  }

  // A wrapped paragraph at the current position.
  para(s: string, o: TextOpts & { x?: number; width?: number; leading?: number; gap?: number } = {}) {
    const x = o.x ?? this.M, width = o.width ?? this.right - x, lead = o.leading ?? (o.size ?? 9.5) * 1.35;
    for (const l of this.wrap(s, width, o)) {
      this.ensure(lead);
      this.text(l, x, this.y, o);
      this.y -= lead;
    }
    this.y -= o.gap ?? 4;
  }

  hr(y = this.y, color = COLORS.line, x1 = this.M, x2 = this.right) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.75, color });
  }

  // A shaded section heading.
  section(title: string) {
    this.ensure(40);
    this.page.drawRectangle({ x: this.M, y: this.y - 4, width: this.width, height: 16, color: COLORS.fill });
    this.text(title.toUpperCase(), this.M + 4, this.y, { size: 8, bold: true });
    this.y -= 20;
  }

  // Label / value pairs in a grid, e.g. the header block of a form.
  fields(pairs: [string, string][], cols = 2) {
    const colW = this.width / cols;
    for (let i = 0; i < pairs.length; i += cols) {
      const row = pairs.slice(i, i + cols);
      const heights = row.map(([, v]) => this.wrap(v || "-", colW - 12, { size: 9.5 }).length);
      const h = 12 + Math.max(...heights) * 12;
      this.ensure(h + 4);
      row.forEach(([k, v], j) => {
        const x = this.M + j * colW;
        this.text(k.toUpperCase(), x, this.y, { size: 7, bold: true, color: COLORS.gray });
        this.wrap(v || "-", colW - 12, { size: 9.5 }).forEach((l, n) => this.text(l, x, this.y - 12 - n * 12, { size: 9.5 }));
      });
      this.y -= h + 6;
    }
  }

  // A simple table. Widths are fractions of the page width and should add to 1.
  table(cols: Col[], rows: string[][], o: { size?: number; boldLast?: boolean } = {}) {
    const size = o.size ?? 8.5, lead = size + 4.5;
    const xs: number[] = [];
    let x = this.M;
    for (const c of cols) { xs.push(x); x += c.width * this.width; }
    const head = () => {
      this.ensure(lead * 2 + 4);
      this.page.drawRectangle({ x: this.M, y: this.y - 4, width: this.width, height: lead + 3, color: COLORS.fill });
      cols.forEach((c, i) => {
        const w = c.width * this.width;
        if (c.align === "right") this.textRight(c.label, xs[i] + w - 4, this.y, { size: size - 1, bold: true, color: COLORS.gray });
        else this.text(c.label, xs[i] + 4, this.y, { size: size - 1, bold: true, color: COLORS.gray });
      });
      this.y -= lead + 4;
    };
    head();
    rows.forEach((r, ri) => {
      const bold = o.boldLast && ri === rows.length - 1;
      const wrapped = r.map((v, i) => (cols[i].align === "right" ? [v] : this.wrap(v ?? "", cols[i].width * this.width - 8, { size, bold })));
      const h = Math.max(...wrapped.map((w) => w.length)) * lead;
      if (this.y - h < this.M + 16) { this.addPage(); head(); }
      wrapped.forEach((lines, i) => {
        const w = cols[i].width * this.width;
        lines.forEach((l, n) => {
          const yy = this.y - n * lead;
          if (cols[i].align === "right") this.textRight(l, xs[i] + w - 4, yy, { size, bold });
          else this.text(l, xs[i] + 4, yy, { size, bold });
        });
      });
      this.y -= h;
      this.hr(this.y + lead - 4, COLORS.line);
    });
    this.y -= 8;
  }

  footer(label: string) {
    const pages = this.doc.getPages();
    pages.forEach((pg, i) => {
      const s = clean(`${label}  |  Page ${i + 1} of ${pages.length}`);
      pg.drawText(s, { x: pg.getWidth() - this.M - this.font.widthOfTextAtSize(s, 7.5), y: 24, size: 7.5, font: this.font, color: COLORS.gray });
    });
  }

  async embedImage(bytes: Uint8Array, type: "png" | "jpg") {
    return type === "png" ? this.doc.embedPng(bytes) : this.doc.embedJpg(bytes);
  }

  save() { return this.doc.save(); }
}

// Company header used on every add-on PDF.
export function companyHeader(p: Pdf, c: { name: string; address: string; phone: string; license_no: string }, title: string, subtitle: string) {
  p.text(c.name, p.M, p.y - 4, { size: 15, bold: true });
  p.text([c.address, c.phone, c.license_no].filter(Boolean).join("   |   "), p.M, p.y - 19, { size: 8, color: COLORS.gray });
  p.textRight(title, p.right, p.y - 4, { size: 12, bold: true, color: COLORS.accent });
  if (subtitle) p.textRight(subtitle, p.right, p.y - 19, { size: 10, bold: true });
  p.y -= 30;
  p.hr();
  p.y -= 18;
}
