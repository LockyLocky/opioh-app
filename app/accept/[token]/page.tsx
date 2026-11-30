import { notFound } from "next/navigation";
import { connection } from "next/server";
import { findPublicContract } from "@/lib/contracts-public";
import { contractNo } from "@/lib/contracts";
import { ContractDocument } from "@/components/ContractDocument";
import { ContractSignForm } from "@/components/ContractSignForm";
import { Logo } from "@/components/Logo";
import { shortDate } from "@/lib/format";

export const metadata = { title: "Proposal", robots: { index: false, follow: false } };

// The page the GC opens from the email: read the proposal, then sign it.
export default async function AcceptPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const found = await findPublicContract(token);
  if (!found) notFound();
  const { contract: c, company } = found;

  // "Opened by GC" on the subcontractor's side.
  if (c.status === "sent" && !c.viewed_at && !found.sample && found.canSign) {
    try { await found.repo.update("contracts", c.id, { viewed_at: new Date().toISOString() }); } catch { /* not important */ }
  }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const expired = c.status === "sent" && c.valid_until && today > c.valid_until;

  return (
    <div className="min-h-dvh pb-16">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <span className="font-semibold">{company.name}</span>
          <span className="flex items-center gap-2 text-xs text-muted">Sent with <Logo /></span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {c.status === "draft" ? (
          <div className="card p-6 text-center">
            <h1 className="h1">This proposal is being revised</h1>
            <p className="mt-2 text-muted">{company.name} is updating proposal {contractNo(c.number)}. You&apos;ll get the new version from them shortly.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm text-muted">Proposal {contractNo(c.number)} from {company.name}</p>
                <h1 className="h1">{c.title || c.project_name}</h1>
              </div>
              <a href={`/accept/${token}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Download PDF</a>
            </div>
            {found.sample && <p className="rounded-lg bg-warn-soft px-4 py-3 text-sm text-warn">This is a sample proposal from a made-up company. It can&apos;t be signed.</p>}
            {c.status === "accepted" && <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm font-semibold text-brand-dark">Accepted by {c.gc_signer_name} on {shortDate(c.accepted_at)}. Thank you.</p>}
            {c.status === "declined" && <p className="rounded-lg bg-paper px-4 py-3 text-sm">You declined this proposal on {shortDate(c.declined_at)}. {company.name} has been told.</p>}
            <ContractDocument c={c} company={company} />
            {c.status === "sent" && (
              <section className="card p-4 sm:p-5">
                <h2 className="mb-3 font-bold">Accept and sign</h2>
                <ContractSignForm
                  token={token} gcName={c.gc_name} defaultName={c.gc_contact_name} defaultEmail={c.gc_contact_email}
                  disabled={found.sample ? "This is a sample proposal, so it can't be signed." : !found.canSign ? `This proposal can't be signed online right now. Please contact ${company.name}.` : expired ? `This proposal expired on ${shortDate(c.valid_until)}. Ask ${company.name} for an updated one.` : undefined}
                />
              </section>
            )}
          </>
        )}
        <p className="text-center text-xs text-muted">Questions about this proposal? Contact {company.name}{company.phone ? ` at ${company.phone}` : ""}.</p>
      </main>
    </div>
  );
}
