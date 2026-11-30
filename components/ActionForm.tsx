"use client";

import { useActionState } from "react";

type State = { error?: string; ok?: string };

// A form that shows the action's error or success message under the fields.
export function ActionForm({
  action, children, submitLabel, className = "space-y-4", resetOnOk = false,
}: {
  action: (s: State, f: FormData) => Promise<State>;
  children: React.ReactNode;
  submitLabel: string;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(async (s: State, f: FormData) => {
    const r = await action(s, f);
    return r;
  }, {});
  return (
    <form action={formAction} className={className} key={resetOnOk && state.ok ? state.ok : undefined}>
      {children}
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state.ok && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{state.ok}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving..." : submitLabel}</button>
    </form>
  );
}
