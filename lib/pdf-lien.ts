import { Pdf, COLORS } from "./pdf-kit.ts";
import { WAIVER_FORMS } from "./lien-forms.ts";
import type { LienWaiver } from "./lien-store.ts";

// One Nevada statutory lien waiver per PDF, laid out like the form in
// NRS 108.2457(5). The statute says the NOTICE on the unconditional forms must
// be in type at least as large as the largest type on the document, so nothing
// here is bigger than the notice (12 pt bold).

const BODY = 11, NOTICE = 12;
const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longDate = (iso: string | null) =>
  iso ? new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

export async function buildLienWaiverPdf(w: LienWaiver): Promise<Uint8Array> {
  const form = WAIVER_FORMS[w.waiver_type];
  const p = await Pdf.create(form.title.join(" "), w.claimant || "Opioh", { margin: 60 });
  p.y -= 6;
  for (const line of form.title) { p.textCenter(line, p.y, { size: NOTICE, bold: true }); p.y -= 17; }
  p.y -= 14;

  // The blanks, in the statute's order.
  const blanks: [string, string][] = [
    ["Property Name:", w.property_name],
    ["Property Location:", w.property_location],
    ["Undersigned's Customer:", w.customer],
    ["Invoice/Payment Application Number:", w.invoice_ref],
    ["Payment Amount:", w.payment_amount ? usd(w.payment_amount) : ""],
  ];
  if (form.fields.includes("payment_period")) blanks.push(["Payment Period:", w.payment_period]);
  if (form.fields.includes("disputed_amount")) blanks.push(["Amount of Disputed Claims:", w.disputed_amount ? usd(w.disputed_amount) : "$0.00"]);
  const labelW = Math.max(...blanks.map(([k]) => p.widthOf(k, { size: BODY, bold: true }))) + 10;
  for (const [k, v] of blanks) {
    const lines = p.wrap(v || " ", p.width - labelW - 4, { size: BODY });
    p.ensure(lines.length * 15 + 4);
    p.text(k, p.M, p.y, { size: BODY, bold: true });
    lines.forEach((l, i) => p.text(l, p.M + labelW, p.y - i * 15, { size: BODY }));
    p.hr(p.y - (lines.length - 1) * 15 - 3, COLORS.line, p.M + labelW, p.right);
    p.y -= lines.length * 15 + 7;
  }
  p.y -= 10;

  for (const para of form.body) p.para(para, { size: BODY, leading: 15, gap: 10 });

  // Signature block.
  p.ensure(110);
  p.y -= 10;
  const line = (label: string, value: string, x: number, width: number) => {
    p.text(label, x, p.y, { size: BODY });
    const lx = x + p.widthOf(label, { size: BODY }) + 6;
    if (value) p.text(value, lx + 2, p.y + 2, { size: BODY });
    p.hr(p.y - 3, COLORS.ink, lx, x + width);
  };
  line("Dated:", longDate(w.waiver_date), p.M, 230);
  p.y -= 30;
  const sigX = p.M + p.width / 2 - 10, sigW = p.right - sigX;
  if (w.claimant) p.text(w.claimant, sigX, p.y + 2, { size: BODY });
  p.hr(p.y - 3, COLORS.ink, sigX, p.right);
  p.y -= 14;
  p.text("(Company Name)", sigX, p.y, { size: 9, color: COLORS.gray });
  p.y -= 26;
  line("By:", w.signer_name, sigX, sigW);
  p.y -= 24;
  line("Its:", w.signer_title, sigX, sigW);
  p.y -= 28;

  if (form.notice) {
    p.ensure(80);
    p.para(form.notice, { size: NOTICE, bold: true, leading: 16, gap: 8 });
  }

  p.footer(`Statutory form, ${form.statute}`);
  return p.save();
}
