"use client";
import { useState } from "react";
import { LINKS } from "@/lib/site";

const PLANS = [
  {
    name: "Free",
    monthly: 0,
    status: "Available now",
    blurb: "Everything you need to hold funds behind a post-quantum key.",
    features: ["Browser wallet and CLI", "Vault, key rotation, agent allowance", "x402 payments SDK", "You pay your own gas"],
    cta: { label: "Open the wallet", href: LINKS.wallet },
  },
  {
    name: "Pro",
    monthly: 20,
    status: "Coming soon",
    blurb: "For people who would rather not run a gas account.",
    features: ["Hosted relayer pays gas for you", "Activity and allowance alerts", "Email support"],
    highlight: true,
  },
  {
    name: "Team",
    monthly: 100,
    status: "Coming soon",
    blurb: "Several vaults with one view for the whole team.",
    features: ["Multiple vaults", "Shared alerts", "Priority support"],
  },
];

export function Pricing() {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div className="mb-8 inline-flex rounded-full border border-line p-1" role="group" aria-label="Billing period">
        {["Monthly", "Yearly"].map((p) => {
          const active = (p === "Yearly") === yearly;
          return (
            <button
              key={p}
              type="button"
              onClick={() => setYearly(p === "Yearly")}
              aria-pressed={active}
              className={`rounded-full px-4 py-1.5 text-sm ${active ? "bg-ink text-bg" : "text-muted"}`}
            >
              {p} {p === "Yearly" && <span className={`ml-1 text-xs ${active ? "text-bg/70" : "text-ink"}`}>2 months free</span>}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {PLANS.map((p) => {
          const price = yearly ? p.monthly * 10 : p.monthly;
          return (
            <div key={p.name} className={`card card-hover flex flex-col p-6 ${p.highlight ? "border-line-strong bg-surface-2" : ""}`}>
              <div className="flex items-center justify-between">
                <p className="text-lg font-semibold">{p.name}</p>
                <span className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${p.status === "Available now" ? "border-ok/40 text-ok" : "border-line-strong text-muted"}`}>{p.status}</span>
              </div>
              <p className="mt-4">
                <span className="text-5xl font-medium tracking-tight">${price}</span>
                <span className="text-muted"> / {yearly ? "year" : "month"}</span>
              </p>
              <p className="mt-3 text-sm text-muted">{p.blurb}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-muted">✓</span> {f}
                  </li>
                ))}
              </ul>
              {p.cta ? (
                <a href={p.cta.href} className="mpill mpill--light mt-6">
                  {p.cta.label}
                </a>
              ) : (
                <button type="button" disabled className="mpill mpill--line mt-6 cursor-not-allowed text-muted opacity-60">
                  Not available yet
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
