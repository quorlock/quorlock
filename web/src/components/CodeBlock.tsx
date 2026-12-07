"use client";
import { useState } from "react";

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group relative my-4 min-w-0 max-w-full overflow-hidden rounded-xl border border-line bg-[#0d0f12]">
      {label && <div className="border-b border-line px-4 py-2 font-mono text-[11px] uppercase tracking-wider text-muted">{label}</div>}
      <pre className={`overflow-x-auto p-4 ${label ? "" : "pt-10"} font-mono text-[13px] leading-relaxed text-ink/90`}>
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="absolute right-2 top-2 rounded-md border border-line-strong bg-surface px-2 py-1 font-mono text-[11px] text-muted opacity-70 transition hover:text-ink group-hover:opacity-100"
        aria-label="Copy code"
      >
        {copied ? "copied" : "copy"}
      </button>
    </div>
  );
}
