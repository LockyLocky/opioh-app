import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client: skips row-level security. Server code only, and only
// after checking the caller is allowed to do the thing.
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set. Add it in Vercel environment variables.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
}
