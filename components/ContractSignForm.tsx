"use client";

import { useActionState, useState } from "react";
import { acceptOnlineAction, declineAction } from "@/app/accept/[token]/actions";
import { SignatureCanvas } from "./SignaturePad";

// The GC accepts (or declines) a proposal from the private link.
export function ContractSignForm({ token, gcName, defaultName, defaultEmail, disabled }: { token: string; gcName: string; defaultName: string; defaultEmail: string; disabled?: string }) {
  const [state, action, pending] = useActionState(acceptOnlineAction, {});
  const [dec, decline, declining] = useActionState(declineAction, {});
  const [sig, setSig] = useState("");
  const [showDecline, setShowDecline] = useState(false);
  if (state.ok) return <p className="rounded-lg bg-brand-soft px-4 py-3 font-semibold text-brand-dark">{state.ok} The signed copy is ready to download above.</p>;
  if (dec.ok) return <p className="rounded-lg bg-paper px-4 py-3">{dec.ok}</p>;

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="signature" value={sig} />
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="name">Your name</label><input id="name" name="name" className="input" defaultValue={defaultName} required autoComplete="name" /></div>
          <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" placeholder="Project Manager" autoComplete="organization-title" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" defaultValue={defaultEmail} autoComplete="email" /></div>
        </div>
        <SignatureCanvas onChange={setSig} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="agree" value="1" className="mt-0.5 h-5 w-5 shrink-0 accent-brand" required />
          <span>I&apos;m authorized to sign for {gcName || "my company"}, and I accept this proposal as the contract for the work described, at the price and on the terms above. I agree to sign electronically.</span>
        </label>
        {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        {disabled && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{disabled}</p>}
        <button className="btn-primary w-full py-3 text-base" disabled={pending || !sig || Boolean(disabled)}>{pending ? "Signing..." : "Accept and sign"}</button>
      </form>
      {!showDecline ? (
        <button type="button" className="w-full text-center text-sm text-muted underline hover:text-ink" onClick={() => setShowDecline(true)}>Not accepting? Let them know</button>
      ) : (
        <form action={decline} className="space-y-2 border-t border-line pt-4">
          <input type="hidden" name="token" value={token} />
          <label className="label" htmlFor="reason">What would need to change? (optional)</label>
          <textarea id="reason" name="reason" rows={3} className="input" />
          {dec.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{dec.error}</p>}
          <button className="btn-secondary" disabled={declining || Boolean(disabled)}>{declining ? "Sending..." : "Decline this proposal"}</button>
        </form>
      )}
    </div>
  );
}
