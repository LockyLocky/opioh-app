"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn, signUp, type AuthState } from "@/app/auth/actions";

function Notice({ state }: { state: AuthState }) {
  if (state.error) return <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>;
  if (state.message) return <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{state.message}</p>;
  return null;
}

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
      <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required className="input" /></div>
      <Notice state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Signing in..." : "Sign in"}</button>
      <p className="text-center text-sm text-muted">New company? <Link href="/signup" className="font-semibold text-brand">Create an account</Link></p>
    </form>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="full_name">Your name</label><input id="full_name" name="full_name" autoComplete="name" required className="input" /></div>
      <div><label className="label" htmlFor="company_name">Company</label><input id="company_name" name="company_name" autoComplete="organization" required className="input" placeholder="e.g. Sierra Peak Electric" /></div>
      <div><label className="label" htmlFor="email">Work email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
      <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" /></div>
      <Notice state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Creating..." : "Create account"}</button>
      <p className="text-center text-sm text-muted">Already have an account? <Link href="/login" className="font-semibold text-brand">Sign in</Link></p>
    </form>
  );
}
