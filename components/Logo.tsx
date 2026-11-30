export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect width="32" height="32" rx="7" fill="#0f7a4a" />
        <circle cx="16" cy="16" r="8" fill="none" stroke="#fff" strokeWidth="3.5" />
      </svg>
      Opioh
    </span>
  );
}
