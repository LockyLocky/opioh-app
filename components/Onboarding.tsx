import Link from "next/link";
import { GROUPS, progress, type Step } from "@/lib/onboarding";

// The getting-started checklist, grouped. In the sample company nothing is
// ticked: each step links to the finished example instead.
export function OnboardingList({ steps, preview }: { steps: Step[]; preview: boolean }) {
  return (
    <div className="space-y-5">
      {GROUPS.map((g) => (
        <section key={g}>
          <h2 className="label">{g}</h2>
          <ol className="card divide-y divide-line">
            {steps.filter((s) => s.group === g).map((s) => {
              const done = !preview && s.done;
              return (
                <li key={s.key} className="flex items-start gap-3 p-4">
                  <span aria-hidden className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${done ? "border-brand bg-brand text-white" : "border-line text-transparent"}`}>✓</span>
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${done ? "text-muted line-through decoration-1" : ""}`}>{s.title}<span className="sr-only">{done ? " (done)" : ""}</span></p>
                    <p className="text-sm text-muted">{s.why}</p>
                  </div>
                  {!done && (
                    <Link href={s.href} className="btn-secondary btn-sm shrink-0">{preview ? "See example" : s.cta}</Link>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

// A small progress card for the top of the board.
export function OnboardingCard({ steps }: { steps: Step[] }) {
  const p = progress(steps);
  if (!p.next) return null;
  return (
    <section className="card flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Getting started: {p.done} of {p.total} done</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-brand" style={{ width: `${p.pct}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">Next: {p.next.title}</p>
      </div>
      <div className="flex gap-2">
        <Link href={p.next.href} className="btn-primary btn-sm">{p.next.cta}</Link>
        <Link href="/start" className="btn-secondary btn-sm">See all</Link>
      </div>
    </section>
  );
}
