import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/AuthForms";
import { isDemo } from "@/lib/db";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (isDemo()) redirect("/board");
  const { error } = await searchParams;
  return <AuthCard title="Sign in"><LoginForm linkError={error === "link"} /></AuthCard>;
}
