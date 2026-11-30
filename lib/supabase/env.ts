// The Supabase project address, cleaned up. People often paste the API URL
// with "/rest/v1/" or a trailing slash on the end, which breaks logins.
export function supabaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

export const supabaseAnonKey = () => (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
