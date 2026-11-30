"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { findPublicContract, isBlocked } from "@/lib/contracts-public";
import { acceptContract, declineContract } from "@/lib/contracts-store";
import { contractNo } from "@/lib/contracts";
import { emailConfigured, sendEmail } from "@/lib/email";
import { isDemo } from "@/lib/db";
import { money } from "@/lib/format";

export type FormState = { error?: string; ok?: string };

const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

export async function acceptOnlineAction(_: FormState, f: FormData): Promise<FormState> {
  const token = s(f.get("token"), 100);
  const found = await findPublicContract(token);
  if (!found) return { error: "This link isn't valid anymore." };
  if (!found.canSign) return { error: found.sample ? "This is a sample proposal, so it can't be signed." : "This proposal can't be signed online right now. Please contact the subcontractor." };
  const name = s(f.get("name"), 120), title = s(f.get("title"), 120), email = s(f.get("email"), 160);
  const signature = String(f.get("signature") ?? "");
  if (!name) return { error: "Type your name." };
  if (!signature.startsWith("data:image/png;base64,") || signature.length > 400_000) return { error: "Sign in the box first." };
  if (f.get("agree") !== "1") return { error: "Tick the box to confirm you can sign for your company." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 60);
  try {
    await acceptContract(found.repo, found.contract, { name, title, email, signature, method: "online", ip, date: today() });
  } catch (e) {
    if (isBlocked(e)) return { error: "This is a sample proposal, so it can't be signed." };
    return { error: e instanceof Error ? e.message : "Couldn't record your signature. Please try again." };
  }
  await tellSubcontractor(found, `${found.contract.gc_name || name} accepted ${contractNo(found.contract.number)}`,
    `${name}${title ? `, ${title}` : ""} signed proposal ${contractNo(found.contract.number)} (${found.contract.title}, ${money(found.contract.contract_amount)}). The job is now set up for pay applications and job cost in Opioh.`);
  revalidatePath(`/accept/${token}`);
  return { ok: "Signed. Thank you." };
}

export async function declineAction(_: FormState, f: FormData): Promise<FormState> {
  const token = s(f.get("token"), 100);
  const found = await findPublicContract(token);
  if (!found) return { error: "This link isn't valid anymore." };
  if (!found.canSign) return { error: "This proposal can't be answered online right now." };
  const reason = s(f.get("reason"), 1000);
  try {
    await declineContract(found.repo, found.contract, reason);
  } catch (e) {
    if (isBlocked(e)) return { error: "This is a sample proposal." };
    return { error: e instanceof Error ? e.message : "Couldn't record that." };
  }
  await tellSubcontractor(found, `${found.contract.gc_name || "The GC"} declined ${contractNo(found.contract.number)}`,
    `${found.contract.gc_name || "The GC"} declined proposal ${contractNo(found.contract.number)} (${found.contract.title}).${reason ? `\n\nTheir note: ${reason}` : ""}\n\nYou can revise it and send it again from Contracts in Opioh.`);
  revalidatePath(`/accept/${token}`);
  return { ok: "Thanks for letting them know." };
}

// A short note to the subcontractor. Best effort: never blocks the GC.
async function tellSubcontractor(found: NonNullable<Awaited<ReturnType<typeof findPublicContract>>>, subject: string, body: string) {
  if (isDemo() || found.sample || !emailConfigured()) return;
  try {
    let to = found.company.reminder_reply_to?.trim();
    if (!to) to = (await found.repo.listMembers()).find((m) => m.role === "owner")?.email ?? "";
    if (!to) return;
    const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    await sendEmail({ fromName: "Opioh", to, subject, text: body, html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;white-space:pre-line">${esc(body)}</div>` });
  } catch (e) {
    console.error("contract notice email failed:", e instanceof Error ? e.message : e);
  }
}
