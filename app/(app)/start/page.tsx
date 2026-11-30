import Link from "next/link";
import { getContext, isAdmin } from "@/lib/db";
import { loadOnboarding } from "@/lib/onboarding-store";
import { progress } from "@/lib/onboarding";
import { OnboardingList } from "@/components/Onboarding";
import { dismissOnboarding } from "./actions";

export const metadata = { title: "Getting started" };

export default async function StartPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const { session, repo } = await getContext();
  if (!isAdmin(session)) {
    return <p className="text-sm text-muted">The getting started checklist is for owners and office admins.</p>;
  }
  const preview = session.access === "preview";
  const steps = await loadOnboarding(session, repo);
  const p = progress(steps);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {q.welcome && session.access === "full" && (
        <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
          You&apos;re subscribed. This is your own company now, empty and ready to set up. Work down the list below.
        </p>
      )}
      <div>
        <h1 className="h1">Getting started</h1>
        <p className="text-sm text-muted">
          {preview
            ? `${p.total} steps that show everything Opioh does. Each one links to a finished example in the sample company. Subscribe to do them in your own.`
            : `${p.total} steps from setup to getting paid. They tick themselves off as you go. ${p.done} of ${p.total} done.`}
        </p>
      </div>
      {preview ? (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm">You&apos;re looking at a sample company. Nothing here can be changed.</p>
          <Link href="/subscribe" className="btn-primary btn-sm">Start subscription</Link>
        </div>
      ) : (
        <div className="h-2 overflow-hidden rounded-full bg-white ring-1 ring-line" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-brand" style={{ width: `${p.pct}%` }} />
        </div>
      )}
      <OnboardingList steps={steps} preview={preview} />
      {!preview && !session.billing.onboarding.dismissed && (
        <form action={dismissOnboarding} className="text-center">
          <button className="text-sm text-muted underline hover:text-ink">Hide the checklist from the board</button>
        </form>
      )}
    </div>
  );
}
