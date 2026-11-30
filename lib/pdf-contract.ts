import { Pdf, COLORS, companyHeader } from "./pdf-kit.ts";
import { money, shortDate } from "./format.ts";
import { contractNo, contractPrice, lines, sovTotal, type GcContract } from "./contracts.ts";
import type { Company } from "./types.ts";

// The proposal / contract the GC reads and signs. Shows the price and the
// schedule of values, never your estimate or costs.
export async function buildContractPdf(c: GcContract, co: Pick<Company, "name" | "address" | "phone" | "license_no">): Promise<Uint8Array> {
  const no = contractNo(c.number);
  const p = await Pdf.create(`${no} ${c.title}`, co.name);
  companyHeader(p, co, "PROPOSAL AND CONTRACT", no);

  const dated = c.sent_at ?? c.created_at;
  p.fields([
    ["To (general contractor)", [c.gc_name, c.gc_contact_name && `Attn: ${c.gc_contact_name}`, c.gc_contact_email].filter(Boolean).join("\n")],
    ["Project", [c.project_name, c.project_address].filter(Boolean).join("\n")],
    ["Owner", [c.owner_name, c.owner_address].filter(Boolean).join("\n")],
    ["Architect", c.architect],
    ["Date", shortDate(dated)],
    ["Proposal valid until", c.valid_until ? shortDate(c.valid_until) : ""],
  ]);
  if (c.title && c.title !== c.project_name) p.para(c.title, { size: 11, bold: true, gap: 8 });

  p.section("Scope of work");
  p.para(c.scope || "-", { gap: 8 });

  const bullets = (title: string, text: string) => {
    const items = lines(text);
    if (!items.length) return;
    p.section(title);
    for (const i of items) {
      p.ensure(14);
      p.text("-", p.M + 4, p.y);
      p.para(i, { x: p.M + 16, gap: 1 });
    }
    p.y -= 6;
  };
  bullets("Inclusions", c.inclusions);
  bullets("Exclusions", c.exclusions);
  if (c.clarifications.trim()) {
    p.section("Clarifications and assumptions");
    p.para(c.clarifications, { gap: 8 });
  }
  if (c.start_date || c.completion_date || c.schedule_notes.trim()) {
    p.section("Schedule");
    const when = [c.start_date && `Start: ${shortDate(c.start_date)}`, c.completion_date && `Substantial completion: ${shortDate(c.completion_date)}`].filter(Boolean).join("     ");
    if (when) p.para(when, { gap: 2 });
    if (c.schedule_notes.trim()) p.para(c.schedule_notes, { gap: 8 });
  }

  const price = contractPrice(c);
  p.section("Contract price and schedule of values");
  p.ensure(30);
  p.text("Contract price", p.M + 4, p.y, { size: 11, bold: true });
  p.textRight(money(price), p.right - 4, p.y, { size: 13, bold: true, color: COLORS.accent });
  p.y -= 22;
  p.table(
    [{ label: "Item", width: 0.1 }, { label: "Description of work", width: 0.65 }, { label: "Scheduled value", width: 0.25, align: "right" }],
    [...c.sov.map((l) => [l.item_no, l.description, money(l.amount)]), ["", "Total", money(sovTotal(c.sov))]],
    { boldLast: true, size: 9 },
  );

  p.section("Payment terms");
  p.para(`Retainage: ${c.retainage_pct}%`, { bold: true, gap: 2 });
  if (c.payment_terms.trim()) p.para(c.payment_terms, { gap: 8 });

  if (c.terms.trim()) {
    p.section("Terms and conditions");
    p.para(c.terms, { size: 8.5, gap: 8 });
  }

  // Signatures
  p.section("Acceptance");
  p.para(`Signing below accepts this proposal as the contract for the work described, at the price and on the terms above. Changes to the work are made by written change order.`, { size: 8.5, gap: 10 });
  p.ensure(130);
  const half = (p.width - 24) / 2;
  const gx = p.M + half + 24;
  p.text(`SUBMITTED BY ${co.name.toUpperCase()}`, p.M, p.y, { size: 7.5, bold: true, color: COLORS.gray });
  p.text(`ACCEPTED BY ${(c.gc_name || "the contractor").toUpperCase()}`, gx, p.y, { size: 7.5, bold: true, color: COLORS.gray });
  const top = p.y - 8;
  if (c.gc_signature?.startsWith("data:image/png;base64,")) {
    try {
      const img = await p.embedImage(Buffer.from(c.gc_signature.split(",")[1], "base64"), "png");
      const s = img.scaleToFit(half - 20, 52);
      p.page.drawImage(img, { x: gx, y: top - s.height, width: s.width, height: s.height });
    } catch { /* unreadable signature image; leave the space blank */ }
  } else if (c.status === "accepted" && c.accept_method === "paper") {
    p.text("Signed on paper", gx, top - 30, { size: 10, color: COLORS.gray });
  }
  const sigLine = top - 58;
  p.hr(sigLine, COLORS.ink, p.M, p.M + half);
  p.hr(sigLine, COLORS.ink, gx, p.right);
  p.text([c.sub_signer_name, c.sub_signer_title].filter(Boolean).join(", ") || "Name and title", p.M, sigLine - 12, { size: 8.5, color: c.sub_signer_name ? COLORS.ink : COLORS.gray });
  if (c.sent_at) p.text(`Date: ${shortDate(c.sent_at)}`, p.M, sigLine - 24, { size: 8.5, color: COLORS.gray });
  if (c.status === "accepted") {
    p.text([c.gc_signer_name, c.gc_signer_title].filter(Boolean).join(", "), gx, sigLine - 12, { size: 8.5 });
    p.text(`Date: ${shortDate(c.accepted_at)}`, gx, sigLine - 24, { size: 8.5, color: COLORS.gray });
    if (c.accept_method === "online") {
      p.text(`Signed online${c.gc_signer_email ? ` by ${c.gc_signer_email}` : ""}${c.accept_ip ? ` from ${c.accept_ip}` : ""}`, gx, sigLine - 36, { size: 7, color: COLORS.gray });
    }
  } else {
    p.text("Name, title and date", gx, sigLine - 12, { size: 8.5, color: COLORS.gray });
  }
  p.y = sigLine - 48;

  p.footer(`${co.name}  |  ${no}`);
  return p.save();
}
