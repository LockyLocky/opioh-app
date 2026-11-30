import type { Repo } from "./db/repo.ts";

// Filled in by the lien waiver feature: drafts the matching Nevada waiver
// when a pay application is sent or paid.
export async function onPayAppSubmitted(repo: Repo, payAppId: string) { void repo; void payAppId; }
export async function onPayAppPaid(repo: Repo, payAppId: string) { void repo; void payAppId; }
