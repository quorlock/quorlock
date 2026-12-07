import Link from "next/link";
import { BRAND, LINKS } from "@/lib/site";
import { Button } from "./ui";
import { CaPill, XLink } from "./SiteLinks";

const COLS = [
  {
    title: "Product",
    links: [
      { href: LINKS.wallet, label: "Open the wallet" },
      { href: "/#download", label: "Download" },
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
              A smart vault on Robinhood Chain whose owner key is post-quantum. Live on testnet. Mainnet is capped at 0.05 ETH per vault.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <CaPill />
              <XLink className="inline-block text-sm text-muted hover:text-ink">𝕏 Follow updates</XLink>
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
