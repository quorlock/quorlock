"use client";
import { useState, type ReactNode } from "react";
import { shortAddress, useSiteConfig } from "@/lib/siteConfig";

/** A link to the project's X account, following the address set in /admin. */
export function XLink({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  const { x } = useSiteConfig();
  return (
    <a className={className} href={x} target="_blank" rel="noopener noreferrer" aria-label={label}>
      {children}
    </a>
  );
}

function useCopy() {
  const [done, setDone] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      window.prompt("Copy the contract address:", text);
    }
  };
  return { done, copy };
}

/** "$QUOR CA 0x…  Copy" pill. Shows "CA soon" until an address is set in /admin. */
export function CaPill({ className = "" }: { className?: string }) {
  const { ticker, ca } = useSiteConfig();
  const { done, copy } = useCopy();
  if (!ca)
    return (
      <span className={`ca-pill ${className}`}>
        <b>{ticker}</b>
        <span className="ca-pill__addr">CA soon</span>
      </span>
    );
  return (
    <button type="button" className={`ca-pill ca-pill--live ${className}`} onClick={() => copy(ca)} title="Copy the contract address">
      <b>{ticker}</b>
      <span className="ca-pill__label">CA</span>
      <code className="ca-pill__addr ca-pill__full">{ca}</code>
      <code className="ca-pill__addr ca-pill__short">{shortAddress(ca)}</code>
      <span className="ca-pill__copy" aria-live="polite">{done ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** The contract address as plain text with a copy button, for fact tables. */
export function CaText({ empty }: { empty: string }) {
  const { ca } = useSiteConfig();
  const { done, copy } = useCopy();
  if (!ca) return <>{empty}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="break-all">{ca}</span>
      <button type="button" onClick={() => copy(ca)} className="rounded-full border border-line-strong px-2.5 py-0.5 font-sans text-xs text-muted hover:text-ink">
        {done ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

/** Shows its children only while no contract address is set (or only once one is, with `live`). */
export function WhenCa({ live, children }: { live?: boolean; children: ReactNode }) {
  const { ca } = useSiteConfig();
  return Boolean(ca) === Boolean(live) ? <>{children}</> : null;
}

export function Ticker() {
  return <>{useSiteConfig().ticker}</>;
}
