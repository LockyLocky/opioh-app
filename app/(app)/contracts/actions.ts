"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext, isAdmin, isDemo } from "@/lib/db";
import { ESTIMATE_KINDS, contractNo, type GcContract, type EstimateKind } from "@/lib/contracts";
import { acceptContract, createContract, deleteContract, getContract, markSent, reviseContract, saveDraft, setBudgetFromEstimate } from "@/lib/contracts-store";
import { buildContractPdf } from "@/lib/pdf-contract";
import { emailConfigured, sendEmail } from "@/lib/email";
import { money, shortDate } from "@/lib/format";

export type FormState = { error?: string; ok?: string };

const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const num = (v: unknown) => {
  const x = Number(String(v ?? "").replace(/[$,%\s]/g, ""));
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
};
// Percentages keep three decimals (Nevada sales tax is 8.265%).
const pct = (v: unknown) => {
  const x = Number(String(v ?? "").replace(/[%,\s]/g, ""));
  return Number.isFinite(x) ? Math.round(x * 1000) / 1000 : 0;
};
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v, 10)) ? s(v, 10) : null);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const message = (e: unknown, fallback: string) => {
  unstable_rethrow(e); // the sample company redirects to the subscribe page
  return e instanceof Error ? e.message : fallback;
};

async function adminContext() {
  const ctx = await getContext();
  if (!isAdmin(ctx.session)) throw new Error("Only owners and admins can work on contracts.");
  return ctx;
}

const refresh = (id?: string) => {
  revalidatePath("/contracts");
  if (id) revalidatePath(`/contracts/${id}`);
  revalidatePath("/pay-apps");
  revalidatePath("/job-cost");
  revalidatePath("/projects");
};

async function appUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "app.opioh.com";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function createContractAction(_: FormState, f: FormData): Promise<FormState> {
  const { session, repo } = await adminContext();
  let projectId = s(f.get("project_id"), 64);
  let id: string;
  try {
    if (!projectId) {
      const name = s(f.get("name"), 160);
      if (!name) return { error: "Pick a job, or name the new one." };
      projectId = await repo.saveProject({
        name, number: s(f.get("number"), 40), address: s(f.get("address")), gc_name: s(f.get("gc_name"), 120),
        gc_contact_name: s(f.get("gc_contact_name"), 120), gc_contact_email: s(f.get("gc_contact_email"), 160), active: true,
      });
    }
    const project = (await repo.listProjects()).find((p) => p.id === projectId);
    if (!project) return { error: "That job no longer exists." };
    const c = session.company;
    id = await createContract(repo, project, {
      taxPct: c.material_tax_pct, markupPct: Math.max(10, c.labor_markup_pct), today: today(),
      signer: { name: session.fullName, title: session.role === "owner" ? "Owner" : "" },
    });
  } catch (e) {
    return { error: message(e, "Couldn't start the contract.") };
  }
  refresh();
  redirect(`/contracts/${id}`);
}

// The builder sends everything as one JSON payload.
export async function saveContractAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  let patch: Partial<GcContract>;
  try {
    const r = JSON.parse(String(f.get("payload") ?? "{}")) as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
    patch = {
      title: s(r.title, 160), project_name: s(r.project_name, 160), project_address: s(r.project_address, 240),
      gc_name: s(r.gc_name, 160), gc_contact_name: s(r.gc_contact_name, 120), gc_contact_email: s(r.gc_contact_email, 160),
      owner_name: s(r.owner_name, 160), owner_address: s(r.owner_address, 240), architect: s(r.architect, 160),
      scope: s(r.scope, 8000), inclusions: s(r.inclusions, 8000), exclusions: s(r.exclusions, 8000), clarifications: s(r.clarifications, 8000),
      start_date: date(r.start_date), completion_date: date(r.completion_date), schedule_notes: s(r.schedule_notes, 2000),
      pricing: r.pricing === "lump_sum" ? "lump_sum" : "estimate", lump_sum: Math.max(0, num(r.lump_sum)),
      markup_pct: Math.min(100, Math.max(0, pct(r.markup_pct))), material_tax_pct: Math.min(20, Math.max(0, pct(r.material_tax_pct))),
      estimate: arr(r.estimate).slice(0, 400).map((l) => ({
        kind: (ESTIMATE_KINDS as readonly string[]).includes(String(l.kind)) ? (l.kind as EstimateKind) : "other",
        ref_id: s(l.ref_id, 64) || null, description: s(l.description, 200), quantity: num(l.quantity), unit: s(l.unit, 20), unit_cost: num(l.unit_cost),
      })).filter((l) => l.description || l.quantity || l.unit_cost),
      sov: arr(r.sov).slice(0, 300).map((l) => ({ item_no: s(l.item_no, 20), description: s(l.description, 200), amount: num(l.amount) }))
        .filter((l) => l.description || l.amount),
      retainage_pct: pct(r.retainage_pct), payment_terms: s(r.payment_terms, 4000), terms: s(r.terms, 20000), valid_until: date(r.valid_until),
      sub_signer_name: s(r.sub_signer_name, 120), sub_signer_title: s(r.sub_signer_title, 120),
    };
  } catch {
    return { error: "Couldn't read the form. Please try again." };
  }
  if (patch.retainage_pct! < 0 || patch.retainage_pct! > 20) return { error: "Retainage should be between 0% and 20%." };
  try {
    await saveDraft(repo, id, patch);
  } catch (e) {
    return { error: message(e, "Couldn't save.") };
  }
  refresh(id);
  return { ok: "Saved." };
}

// Locks the proposal, makes the signing link, and emails it to the GC if asked.
export async function sendContractAction(_: FormState, f: FormData): Promise<FormState> {
  const { session, repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const email = f.get("email") === "1";
  let c: GcContract;
  try {
    c = await markSent(repo, id);
  } catch (e) {
    return { error: message(e, "Couldn't send it.") };
  }
  refresh(id);
  const link = `${await appUrl()}/accept/${c.share_token}`;
  if (!email) return { ok: "Ready to sign. Copy the link below and send it to the GC." };
  const to = c.gc_contact_email.trim();
  if (!to) return { ok: "It's ready to sign, but there's no GC email on it. Copy the link below and send it yourself." };
  if (isDemo()) return { ok: `Demo mode: no email was sent. The GC would get a link to sign at ${to}.` };
  if (!emailConfigured()) return { ok: "It's ready to sign, but email isn't set up yet (RESEND_API_KEY). Copy the link below and send it yourself." };

  const co = await repo.getCompany();
  const pdf = await buildContractPdf(c, co);
  let replyTo = co.reminder_reply_to.trim();
  if (!replyTo) replyTo = (await repo.listMembers()).find((m) => m.role === "owner")?.email ?? session.email;
  const no = contractNo(c.number);
  const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const hi = c.gc_contact_name ? `Hi ${c.gc_contact_name.split(" ")[0]},` : "Hello,";
  const lines = [
    hi, "",
    `Here is our proposal ${no} for ${c.project_name}, ${money(c.contract_amount)}${c.valid_until ? `, good through ${shortDate(c.valid_until)}` : ""}. The PDF is attached.`,
    "", `You can review and sign it online here: ${link}`, "", "Questions? Just reply to this email.", "", `${c.sub_signer_name || co.name}`, co.name, co.phone,
  ];
  const res = await sendEmail({
    fromName: co.name, to, replyTo, subject: `Proposal ${no} from ${co.name}: ${c.title}`.slice(0, 180),
    text: lines.join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#14171f">
<p>${esc(hi)}</p>
<p>Here is our proposal <b>${esc(no)}</b> for <b>${esc(c.project_name)}</b>, <b>${esc(money(c.contract_amount))}</b>${c.valid_until ? `, good through ${esc(shortDate(c.valid_until))}` : ""}. The PDF is attached.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#0f7a4a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Review and sign</a></p>
<p>Questions? Just reply to this email.</p>
<p>${esc(c.sub_signer_name || co.name)}<br>${esc(co.name)}${co.phone ? `<br>${esc(co.phone)}` : ""}</p></div>`,
    attachments: [{ filename: `${no} ${c.title}`.replace(/[^\w\- ]+/g, "").slice(0, 80).trim() + ".pdf", content: pdf }],
  });
  if (!res.ok) return { error: `It's ready to sign, but the email didn't go out: ${res.error}. Copy the link below instead.` };
  return { ok: `Sent to ${to}.` };
}

export async function reviseContractAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  await reviseContract(repo, id);
  refresh(id);
}

export async function deleteContractAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  await deleteContract(repo, id);
  refresh();
  redirect("/contracts");
}

// The GC signed on paper, or on their own subcontract form.
export async function markAcceptedAction(_: FormState, f: FormData): Promise<FormState> {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const c = await getContract(repo, id);
  if (!c) return { error: "That contract no longer exists." };
  const name = s(f.get("name"), 120);
  if (!name) return { error: "Who signed it for the GC?" };
  try {
    await acceptContract(repo, c, { name, title: s(f.get("title"), 120), email: "", signature: null, method: "paper", ip: "", date: date(f.get("date")) ?? today() });
  } catch (e) {
    return { error: message(e, "Couldn't record it.") };
  }
  refresh(id);
  return { ok: "Recorded. The job is set up from this contract." };
}

export async function applyEstimateBudgetAction(f: FormData) {
  const { repo } = await adminContext();
  const id = s(f.get("id"), 64);
  const c = await getContract(repo, id);
  if (!c || c.status !== "accepted") return;
  await setBudgetFromEstimate(repo, c);
  refresh(id);
}
