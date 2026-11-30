// Only allow redirects to pages on this site (blocks "//evil.com" and full URLs).
export function safeNext(next: string | null | undefined, fallback = "/board") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
