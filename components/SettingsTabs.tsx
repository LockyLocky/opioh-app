import Link from "next/link";

const TABS = [
  { href: "/settings", label: "Company & markups" },
  { href: "/settings/rates", label: "Price book" },
  { href: "/settings/team", label: "Team" },
  { href: "/subscribe", label: "Subscription" },
  { href: "/start", label: "Getting started" },
];

export function SettingsTabs({ current }: { current: string }) {
  return (
    <div className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-line px-4">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${current === t.href ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}
