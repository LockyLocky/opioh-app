import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { CreateCompanyForm } from "@/components/AuthForms";
import { signOut } from "@/app/auth/actions";
import { isDemo } from "@/lib/db";
import { createSupabaseServer } from "@/lib/supabase/server";

export const metadata = { title: "Set up your company" };

export default async function NoCompany({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  if (isDemo()) redirect("/board");
  const { problem } = await searchParams;
  const sb = await createSupabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");

  const signOutButton = (
    <form action={signOut} className="mt-4"><button className="btn-secondary w-full">Sign out</button></form>
  );

  if (problem === "load") {
    return (
      <AuthCard title="Your company couldn't load">
        <p className="mb-2 text-sm text-muted">
          You&apos;re signed in as <strong>{data.user.email}</strong> and linked to a company, but the app couldn&apos;t read it.
          This is a setup problem, not something wrong with your account.
        </p>
        <p className="text-sm text-muted">
          The usual cause is a database update that was run before the matching app update went live. Deploy the latest app version, then reload this page.
        </p>
        {signOutButton}
      </AuthCard>
    );
  }

  const meta = data.user.user_metadata ?? {};
  return (
    <AuthCard title="Set up your company">
      <p className="-mt-2 mb-4 text-sm text-muted">
        You&apos;re signed in as <strong>{data.user.email}</strong>, but this login isn&apos;t part of a company yet.
        Name your company to start using Opioh as its owner. If your company already uses Opioh, ask its owner to add you from Settings instead.
      </p>
      <CreateCompanyForm defaultName={typeof meta.full_name === "string" ? meta.full_name : ""} />
      {signOutButton}
    </AuthCard>
  );
}
