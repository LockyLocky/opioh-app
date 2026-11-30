"use client";

import { useState } from "react";

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <input readOnly value={url} className="input min-w-0 flex-1 text-xs" onFocus={(e) => e.target.select()} aria-label="Signing link" />
      <button type="button" className="btn-secondary btn-sm" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select the field instead */ }
      }}>{copied ? "Copied" : "Copy link"}</button>
    </div>
  );
}
