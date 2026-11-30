import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { ForgotPasswordForm } from "@/components/AuthForms";
import { isDemo } from "@/lib/db";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  if (isDemo()) redirect("/board");
  return (
    <AuthCard title="Reset your password">
      <p className="-mt-2 mb-4 text-sm text-muted">We&apos;ll email you a link to choose a new one.</p>
      <ForgotPasswordForm />
    </AuthCard>
  );
}
