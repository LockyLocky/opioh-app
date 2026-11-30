import { AuthCard } from "@/components/AuthCard";
import { signOut } from "@/app/auth/actions";

export default function NoCompany() {
  return (
    <AuthCard title="Almost there">
      <p className="mb-4 text-sm text-muted">Your login isn&apos;t linked to a company yet. Ask the person who runs Opioh at your company to add you from Settings, then sign in again.</p>
      <form action={signOut}><button className="btn-secondary w-full">Sign out</button></form>
    </AuthCard>
  );
}
