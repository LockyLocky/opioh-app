"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createSupabaseServer } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string };

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const sb = await createSupabaseServer();
  const { error } = await sb.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: friendly(error.message) };
  redirect("/board");
}

// Supabase's messages, in plain words.
function friendly(msg: string) {
  if (msg === "Invalid login credentials") return "That email and password don't match.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email first. Check your inbox for the link from Opioh.";
  if (/rate limit/i.test(msg)) return "Too many emails were sent in a short time. Please wait a few minutes and try again.";
  if (/already registered/i.test(msg)) return "That email already has an account. Sign in instead, or reset your password.";
  return msg;
}

async function siteOrigin() {
  const h = await headers();
  return h.get("origin") ?? `https://${h.get("host")}`;
}

export async function requestPasswordReset(_: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim();
  if (!email.includes("@")) return { error: "Enter the email you sign in with." };
  const sb = await createSupabaseServer();
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${await siteOrigin()}/auth/confirm?next=/reset-password` });
  if (error && /rate limit/i.test(error.message)) return { error: friendly(error.message) };
  // Same answer either way, so this page can't be used to find out who has an account.
  return { message: "If that email has an Opioh account, a reset link is on its way. It works for one hour." };
}

export async function setNewPassword(_: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const sb = await createSupabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) return { error: "This reset link has expired. Request a new one from the sign-in page." };
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: friendly(error.message) };
  redirect("/board");
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const full_name = String(form.get("full_name") ?? "").trim();
  const company_name = String(form.get("company_name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!full_name || !company_name) return { error: "Please fill in your name and company." };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };

  const origin = await siteOrigin();
  const sb = await createSupabaseServer();
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { full_name, company_name }, emailRedirectTo: `${origin}/board` },
  });
  if (error) return { error: friendly(error.message) };
  if (!data.session) return { message: "Check your email for a link to finish signing up." };
  redirect("/board");
}

export async function signOut() {
  const sb = await createSupabaseServer();
  await sb.auth.signOut();
  redirect("/login");
}

// For a signed-in person with no company: create one and make them the owner.
export async function createMyCompany(_: AuthState, form: FormData): Promise<AuthState> {
  const company_name = String(form.get("company_name") ?? "").trim();
  const my_name = String(form.get("full_name") ?? "").trim();
  if (!company_name || !my_name) return { error: "Please fill in your name and company." };
  const sb = await createSupabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  const { error } = await sb.rpc("create_company_for_me", { company_name, my_name });
  if (error) {
    console.error("createMyCompany failed:", error.message);
    return { error: `Couldn't create the company: ${error.message}` };
  }
  redirect("/board");
}
