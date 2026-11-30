import Link from "next/link";
import { getContext, isAdmin, isDemo } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { BottomNav, TopNav } from "@/components/Nav";
import { signOut } from "@/app/auth/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { session } = await getContext();
  const demo = isDemo();
  return (
    <div className="min-h-dvh pb-24 md:pb-10">
      {demo && (
        <div className="bg-warn-soft px-4 py-1.5 text-center text-xs text-warn">
          Demo mode with sample data. Changes are kept in memory and reset from time to time.
        </div>
      )}
      {session.access === "preview" && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-ink px-4 py-2 text-center text-sm text-white">
          <span>You&apos;re looking around a sample company. Nothing here can be changed.</span>
          <span className="flex gap-3">
            <Link href="/start" className="underline hover:no-underline">Take the tour</Link>
            <Link href="/subscribe" className="font-semibold underline hover:no-underline">Start subscription</Link>
          </span>
        </div>
      )}
      {session.access === "lapsed" && (
        <div className="bg-warn-soft px-4 py-2 text-center text-sm text-warn">
          Your subscription has ended, so everything is read-only.{" "}
          <Link href="/subscribe" className="font-semibold underline">Restart it</Link>
        </div>
      )}
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/board" className="flex items-center gap-3">
            <Logo />
            <span className="hidden truncate border-l border-line pl-3 text-sm text-muted sm:inline">{session.company.name}{session.access === "preview" ? " (sample)" : ""}</span>
          </Link>
          <TopNav admin={isAdmin(session)} />
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted lg:inline">{session.fullName}</span>
            {!demo && (
              <form action={signOut}><button className="text-muted hover:text-ink">Sign out</button></form>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5 sm:py-8">{children}</main>
      <BottomNav />
    </div>
  );
}
