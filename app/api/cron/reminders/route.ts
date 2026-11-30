import { connection } from "next/server";
import { isDemo } from "@/lib/db";
import { createDemoRepo, demoSession } from "@/lib/db/demo";
import { createSupabaseRepo } from "@/lib/db/supabase";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { runDueReminders } from "@/lib/reminders-run";
import type { Company, SessionInfo } from "@/lib/types";

// Runs once a weekday morning (see vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>", so nobody else can trigger it.
export async function GET(req: Request) {
  await connection();
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized" }, { status: 401 });

  if (isDemo()) {
    const s = demoSession();
    return Response.json({ demo: true, results: await runDueReminders(createDemoRepo(), s.company) });
  }

  const admin = supabaseAdmin();
  const { data: companies, error } = await admin.from("companies").select("*").eq("reminders_enabled", true);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const results: Record<string, unknown> = {};
  for (const raw of companies ?? []) {
    const company = {
      ...raw,
      labor_markup_pct: Number(raw.labor_markup_pct), material_markup_pct: Number(raw.material_markup_pct),
      equipment_markup_pct: Number(raw.equipment_markup_pct), material_tax_pct: Number(raw.material_tax_pct),
    } as Company;
    // The service key skips row-level security; the repo still filters every query to this one company.
    const session: SessionInfo = { userId: "", email: "", fullName: "Opioh follow-ups", role: "owner", company };
    try {
      results[company.id] = await runDueReminders(createSupabaseRepo(admin, session), company);
    } catch (e) {
      results[company.id] = { error: e instanceof Error ? e.message : "failed" };
    }
  }
  return Response.json({ results });
}
