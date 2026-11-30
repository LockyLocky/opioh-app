import "server-only";

// Sends email through Resend's HTTP API (the same Resend account that sends
// login emails through Supabase). Needs RESEND_API_KEY in Vercel.

export const emailConfigured = () => !!process.env.RESEND_API_KEY?.trim();

export type OutgoingEmail = {
  fromName: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Uint8Array }[];
};

export async function sendEmail(m: OutgoingEmail): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, error: "RESEND_API_KEY is not set in Vercel." };
  const address = process.env.EMAIL_FROM_ADDRESS?.trim() || "noreply@opioh.com";
  const name = m.fromName.replace(/[<>",;]/g, "").trim().slice(0, 80) || "Opioh";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `${name} <${address}>`,
        to: [m.to],
        reply_to: m.replyTo || undefined,
        subject: m.subject,
        html: m.html,
        text: m.text,
        attachments: m.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64") })),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, error: body.message || `Resend answered ${res.status}` };
    return { ok: true, id: body.id ?? "" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not reach Resend." };
  }
}
