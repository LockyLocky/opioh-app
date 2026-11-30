"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/board", label: "Board", icon: "M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z" },
  { href: "/tickets", label: "Tickets", icon: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM8 8h8M8 12h8M8 16h5" },
  { href: "/tickets/new", label: "New", icon: "M12 5v14M5 12h14", primary: true },
  { href: "/projects", label: "Projects", icon: "M3 21V8l9-5 9 5v13M9 21v-7h6v7" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
];

function active(path: string, href: string) {
  if (href === "/tickets") return path.startsWith("/tickets") && path !== "/tickets/new";
  return path === href || path.startsWith(href + "/");
}

export function TopNav() {
  const path = usePathname();
  return (
    <nav className="hidden items-center gap-1 md:flex">
      {ITEMS.map((i) =>
        i.primary ? (
          <Link key={i.href} href={i.href} className="btn-primary btn-sm ml-2">+ New ticket</Link>
        ) : (
          <Link key={i.href} href={i.href} className={`rounded-lg px-3 py-2 text-sm font-medium ${active(path, i.href) ? "bg-brand-soft text-brand-dark" : "text-muted hover:text-ink"}`}>
            {i.label}
          </Link>
        )
      )}
    </nav>
  );
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="grid grid-cols-5">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${i.primary ? "text-brand" : active(path, i.href) ? "text-brand-dark" : "text-muted"}`}>
            <span className={i.primary ? "flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white" : "flex h-9 items-center"}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={i.primary ? 2.5 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={i.icon} /></svg>
            </span>
            {i.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
