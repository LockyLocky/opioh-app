import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/AuthForms";
import { isDemo } from "@/lib/db";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  if (isDemo()) redirect("/board");
  return <AuthCard title="Sign in"><LoginForm /></AuthCard>;
}
