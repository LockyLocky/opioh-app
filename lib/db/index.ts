import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServer } from "../supabase/server.ts";
import { createSupabaseRepo, loadSupabaseSession } from "./supabase.ts";
import { createDemoRepo, demoSession } from "./demo.ts";
import type { Repo } from "./repo.ts";
import type { SessionInfo } from "../types.ts";

// Demo mode runs with sample data in memory and no login. It turns on when
// DEMO_MODE=1, or when Supabase isn't configured yet.
export const isDemo = () => process.env.DEMO_MODE === "1" || !process.env.NEXT_PUBLIC_SUPABASE_URL;

export async function getSession(): Promise<SessionInfo | null> {
  if (isDemo()) return demoSession();
  return loadSupabaseSession(await createSupabaseServer());
}

// For pages and actions: the signed-in person plus storage scoped to their company.
export async function getContext(): Promise<{ session: SessionInfo; repo: Repo }> {
  await connection(); // always render fresh, never at build time
  if (isDemo()) return { session: demoSession(), repo: createDemoRepo() };
  const sb = await createSupabaseServer();
  let session = await loadSupabaseSession(sb);
  if (!session) {
    const { data } = await sb.auth.getUser();
    if (!data.user) redirect("/login");

    // Tell "has no company" apart from "has one, but it failed to load".
    const { data: rows, error: memberError } = await sb.from("company_members").select("company_id").eq("user_id", data.user.id).limit(1);
    if (memberError || (rows && rows.length > 0)) {
      console.error("getContext: company failed to load for", data.user.id, memberError?.message ?? "(membership exists)");
      redirect("/no-company?problem=load");
    }

    // First visit after sign-up: create the company they named.
    const meta = data.user.user_metadata ?? {};
    if (typeof meta.company_name === "string" && meta.company_name.trim()) {
      const { error } = await sb.rpc("create_company_for_me", { company_name: meta.company_name, my_name: String(meta.full_name ?? "") });
      if (error) console.error("getContext: create_company_for_me failed:", error.message);
      session = await loadSupabaseSession(sb);
    }
    // No company and no name to make one from: let them set it up themselves.
    if (!session) redirect("/no-company");
  }
  return { session, repo: createSupabaseRepo(sb, session) };
}

export const isAdmin = (s: SessionInfo) => s.role === "owner" || s.role === "admin";
