import { Pdf, companyHeader, COLORS } from "./pdf-kit.ts";
import { crewTotals, type FullReport } from "./daily-reports.ts";
import { coNo, num, shortDate, ticketNo } from "./format.ts";
import type { Company, Project, TicketSummary } from "./types.ts";

// Daily report PDF: a clean record of one day on site. No prices.
export async function buildDailyReportPdf(
  r: FullReport, project: Project | undefined, tickets: TicketSummary[],
  photos: { caption: string; bytes: Uint8Array | null }[], c: Company,
): Promise<Uint8Array> {
  const p = await Pdf.create(`Daily report ${r.report_date}`, c.name);
  companyHeader(p, c, "DAILY REPORT", shortDate(r.report_date));
  const totals = crewTotals(r.crew);
  const temps = [r.temp_high !== null && `high ${r.temp_high}F`, r.temp_low !== null && `low ${r.temp_low}F`].filter(Boolean).join(", ");
  p.fields([
    ["Project", [project?.name, project?.number && `Job # ${project.number}`].filter(Boolean).join("  -  ")],
    ["General contractor", project?.gc_name ?? ""],
    ["Site", project?.address ?? ""],
    ["Weather", [r.weather, temps].filter(Boolean).join(", ")],
    ["Crew / man-hours", `${num(totals.workers)} people, ${num(totals.manHours)} man-hours`],
    ["Prepared by", r.created_by_name],
  ]);

  p.section("Crew");
  if (r.crew.length) {
    p.table(
      [{ label: "Classification", width: 0.34 }, { label: "Names", width: 0.3 }, { label: "People", width: 0.09, align: "right" }, { label: "Hours", width: 0.09, align: "right" }, { label: "OT", width: 0.08, align: "right" }, { label: "Man-hrs", width: 0.1, align: "right" }],
      [...r.crew.map((x) => [x.classification, x.names, num(x.workers), num(x.hours), num(x.ot_hours), num(x.workers * (x.hours + x.ot_hours))]),
        ["Total", "", num(totals.workers), "", "", num(totals.manHours)]],
      { boldLast: true },
    );
  } else p.para("No crew listed.", { color: COLORS.gray });

  const block = (title: string, text: string) => {
    if (!text) return;
    p.section(title);
    p.para(text, { gap: 8 });
  };
  block("Work performed", r.work_performed);
  block(`Delays and problems${r.delay_hours ? ` (${num(r.delay_hours)} hours lost)` : ""}`, r.delays || (r.delay_hours ? "Hours lost, no description." : ""));
  block("Deliveries and equipment", r.deliveries);
  block("Inspections, visitors and meetings", r.visitors);
  block("Safety", r.safety);

  if (tickets.length) {
    p.section("T&M tickets for extra work this day");
    for (const t of tickets) p.para(`${coNo(t.co_number) || ticketNo(t.number)}  ${t.title}${t.status === "draft" ? " (not signed yet)" : " (signed by GC)"}`);
  }

  // Photos, two across.
  const imgs = [];
  for (const ph of photos) {
    if (!ph.bytes) continue;
    try {
      const isPng = ph.bytes[0] === 0x89 && ph.bytes[1] === 0x50;
      imgs.push({ img: await p.embedImage(ph.bytes, isPng ? "png" : "jpg"), caption: ph.caption });
    } catch { /* skip unreadable photos */ }
  }
  if (imgs.length) {
    p.section("Photos");
    const colW = (p.width - 16) / 2, maxH = 200;
    for (let i = 0; i < imgs.length; i += 2) {
      const pair = imgs.slice(i, i + 2).map((x) => ({ ...x, s: x.img.scaleToFit(colW, maxH) }));
      const h = Math.max(...pair.map((x) => x.s.height)) + 16;
      p.ensure(h);
      pair.forEach((x, j) => {
        const left = p.M + j * (colW + 16);
        p.page.drawImage(x.img, { x: left, y: p.y - x.s.height, width: x.s.width, height: x.s.height });
        if (x.caption) p.text(x.caption.slice(0, 70), left, p.y - x.s.height - 11, { size: 8, color: COLORS.gray });
      });
      p.y -= h + 6;
    }
  }

  p.footer(`${project?.name ?? ""} daily report ${shortDate(r.report_date)}`);
  return p.save();
}
