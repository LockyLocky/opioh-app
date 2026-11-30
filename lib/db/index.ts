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
    // First visit after sign-up: create the company they named.
    const meta = data.user.user_metadata ?? {};
    if (typeof meta.company_name === "string" && meta.company_name.trim()) {
      await sb.rpc("create_company_for_me", { company_name: meta.company_name, my_name: String(meta.full_name ?? "") });
      session = await loadSupabaseSession(sb);
    }
    if (!session) redirect("/no-company");
  }
  return { session, repo: createSupabaseRepo(sb, session) };
}

export const isAdmin = (s: SessionInfo) => s.role === "owner" || s.role === "admin";
