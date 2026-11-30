import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { SignupForm } from "@/components/AuthForms";
import { isDemo } from "@/lib/db";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  if (isDemo()) redirect("/board");
  return (
    <AuthCard title="Set up your company">
      <p className="-mt-2 mb-4 text-sm text-muted">You&apos;ll be the owner. You can add your foremen and office staff after.</p>
      <SignupForm />
    </AuthCard>
  );
}
