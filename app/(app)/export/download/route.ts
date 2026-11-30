import { getContext, isAdmin } from "@/lib/db";
import { buildExport, FORMATS, type ExportFormat } from "@/lib/export";
import { applyFilter, readFilter } from "../filter";
import type { Ticket } from "@/lib/types";

export async function GET(req: Request) {
  const { session, repo } = await getContext();
  if (!isAdmin(session)) return new Response("Only owners and admins can export.", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const format = (sp.format in FORMATS ? sp.format : "qbo") as ExportFormat;
  const invoiceDate = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const list = applyFilter(await repo.listTickets(), readFilter(sp));
  const tickets = (await Promise.all(list.map((t) => repo.getTicket(t.id)))).filter((t): t is Ticket => !!t);
  const c = session.company;
  const body = buildExport(format, tickets, {
    invoiceDate, termsDays: c.acct_terms_days, arAccount: c.acct_ar_account, incomeAccount: c.acct_income_account, item: c.acct_item_name,
  });
  const name = `opioh-change-orders-${format}-${invoiceDate}.${FORMATS[format].ext}`;
  return new Response(body, {
    headers: {
      "Content-Type": format === "iif" ? "text/plain; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
