import Link from "next/link";
import { BRAND, LINKS } from "@/lib/site";
import { Button } from "./ui";
import { CaPill, XLink } from "./SiteLinks";

const COLS = [
  {
    title: "Product",
    links: [
      { href: LINKS.wallet, label: "Open the wallet" },
      { href: LINKS.download, label: "Download" },
      { href: "/#pricing", label: "Pricing" },
      { href: "/#costs", label: "Costs" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: LINKS.docs, label: "Guide" },
      { href: LINKS.try, label: "Playground" },
      { href: LINKS.benchmark, label: "Benchmark" },
      { href: LINKS.tokenomics, label: "Tokenomics" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "Developers",
    links: [
      { href: "/docs/#x402", label: "Agent payments (x402)" },
      { href: "/docs/#deploy", label: "Deploy from source" },
      { href: "/docs/#network", label: "Network details" },
      { href: "/docs/#troubleshooting", label: "Troubleshooting" },
      { href: LINKS.github, label: "GitHub ↗" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/terms/", label: "Terms" },
      { href: "/privacy/", label: "Privacy" },
      { href: "/refunds/", label: "Refunds" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mfoot" data-theme="dark">
      <div className="mwrap">
        <div className="mfoot__top">
          <div>
            <h2 className="mh mh--m" data-split>
              Start on testnet.
              <br />
              It&apos;s free.
            </h2>
            <p className="mp mt-6">
              Create a wallet, grab test ETH from the faucet, and send your first post-quantum-signed transaction in a few minutes.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <Button href={LINKS.wallet}>Open the wallet</Button>
              <Button href={LINKS.docs} variant="ghost">Read the guide</Button>
            </div>
            <p className="mp mt-10 text-sm">
              A smart vault on Robinhood Chain whose owner key is post-quantum. Live on testnet and mainnet; mainnet is capped at 0.05 ETH per vault. Source code on GitHub, MIT licence.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <CaPill />
              <XLink className="inline-block text-sm text-muted hover:text-ink">𝕏 Follow updates</XLink>
              <a className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink" href={LINKS.github} target="_blank" rel="noopener noreferrer">
                <svg className="inline-block" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
                GitHub
              </a>
            </div>
          </div>
          <div className="mfoot__cols">
            {COLS.map((c) => (
              <div key={c.title}>
                <small>{c.title}</small>
                {c.links.map((l) =>
                  l.href.startsWith("http") ? (
                    <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
                  ) : l.href.endsWith(".html") ? (
                    <a key={l.label} href={l.href}>{l.label}</a>
                  ) : (
                    <Link key={l.label} href={l.href}>{l.label}</Link>
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mfoot__bot">
          <span>
            © {new Date().getFullYear()} {BRAND}
          </span>
          <span>Nothing on this site is investment advice.</span>
        </div>
      </div>
    </footer>
  );
}
