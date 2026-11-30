import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { NewPasswordForm } from "@/components/AuthForms";
import { isDemo } from "@/lib/db";

export const metadata = { title: "Choose a new password" };

// Reached from the reset email (via /auth/confirm, which signs the person in first).
export default function ResetPasswordPage() {
  if (isDemo()) redirect("/board");
  return (
    <AuthCard title="Choose a new password">
      <NewPasswordForm />
    </AuthCard>
  );
}
