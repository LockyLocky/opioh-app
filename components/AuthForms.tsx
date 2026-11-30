"use client";

import { useActionState } from "react";
import Link from "next/link";
import { createMyCompany, requestPasswordReset, setNewPassword, signIn, signUp, type AuthState } from "@/app/auth/actions";

function Notice({ state }: { state: AuthState }) {
  if (state.error) return <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>;
  if (state.message) return <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{state.message}</p>;
  return null;
}

export function LoginForm({ linkError }: { linkError?: boolean }) {
  const [state, action, pending] = useActionState(signIn, linkError ? { error: "That email link has expired or was already used. Sign in, or reset your password to get a new one." } : {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className="label" htmlFor="password">Password</label>
          <Link href="/forgot-password" className="text-xs font-semibold text-brand">Forgot password?</Link>
        </div>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
      </div>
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

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
      <Notice state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Sending..." : "Email me a reset link"}</button>
      <p className="text-center text-sm text-muted"><Link href="/login" className="font-semibold text-brand">Back to sign in</Link></p>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(setNewPassword, {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="password">New password</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" /></div>
      <div><label className="label" htmlFor="confirm">Type it again</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required className="input" /></div>
      <Notice state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving..." : "Save new password"}</button>
    </form>
  );
}

export function CreateCompanyForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState(createMyCompany, {});
  return (
    <form action={action} className="space-y-4">
      <div><label className="label" htmlFor="full_name">Your name</label><input id="full_name" name="full_name" defaultValue={defaultName} autoComplete="name" required className="input" /></div>
      <div><label className="label" htmlFor="company_name">Company</label><input id="company_name" name="company_name" autoComplete="organization" required className="input" placeholder="e.g. Sierra Peak Electric" /></div>
      <Notice state={state} />
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Setting up..." : "Set up my company"}</button>
    </form>
  );
}
