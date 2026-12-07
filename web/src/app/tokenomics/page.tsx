import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { BarList } from "@/components/bench/BarList";
import { BRAND, TICKER } from "@/lib/site";
import { CaPill, CaText, WhenCa } from "@/components/SiteLinks";

export const metadata: Metadata = { title: "Tokenomics (draft)", description: "A proposed token design. Not launched. Not investment advice." };


const ALLOC = [
  { label: "Community and ecosystem", value: 40, note: "grants, relayer subsidies, integrations" },
  { label: "Treasury", value: 20, note: "multi-year runway, held by a multisig" },
  { label: "Core contributors", value: 18, note: "1-year cliff, 3-year vesting" },
  { label: "Security and audits", value: 10, note: "audits and bug bounties" },
  { label: "Liquidity", value: 7, note: "only at launch, if any" },
  { label: "Early supporters", value: 5, note: "1-year cliff, 2-year vesting" },
];

export default function Tokenomics() {
  return (
    <Container className="max-w-4xl py-14">
      <WhenCa>
      <div className="rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">
        <b className="text-warn">DRAFT. No token exists.</b> This page is a proposal for discussion. There is no contract address, no sale and no airdrop. Anyone offering you {TICKER} is
        not us. Nothing here is investment advice.
      </div>
      </WhenCa>
      <WhenCa live>
        <div className="rounded-2xl border border-line-strong p-4 text-sm">
          <p className="mb-3">
            <b>Official {TICKER} contract.</b> This is the only address we use. Check it here or on our X account before you trade. Nothing here is investment advice.
          </p>
          <CaPill />
        </div>
      </WhenCa>

      <p className="meyebrow mt-12">Tokenomics</p>
      <h1 className="mh mh--m">A proposed {TICKER} design</h1>
      <p className="mt-6 text-lg text-muted">
        {BRAND} works without a token today: you pay gas in ETH and nothing else. A token would only make sense if it pays for something real, such as relayed
        transactions and audits. These figures are placeholders and will change.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-6">
        <BarList title="Proposed allocation" unit="%" bars={ALLOC.map((a) => ({ ...a, display: `${a.value}%` }))} />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="card p-6">
            <h2 className="font-semibold">Possible uses</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>• Pay the hosted relayer instead of holding ETH</li>
              <li>• Fund audits and bug bounties for the verifier</li>
              <li>• Vote on default parameters, such as the mainnet vault cap</li>
            </ul>
          </div>
          <div className="card p-6">
            <h2 className="font-semibold">What it will not do</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>• Give anyone control over your vault</li>
              <li>• Be required to use the wallet or the contracts</li>
              <li>• Promise returns of any kind</li>
            </ul>
          </div>
        </div>

        <div className="card p-6 text-sm">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><dt className="text-muted">Contract address</dt><dd className="font-mono"><CaText empty="none: not deployed" /></dd></div>
            <div><dt className="text-muted">Total supply</dt><dd className="font-mono">to be decided</dd></div>
            <div><dt className="text-muted">Launch date</dt><dd className="font-mono">none planned</dd></div>
            <div><dt className="text-muted">Status</dt><dd className="font-mono"><WhenCa><span className="text-warn">draft</span></WhenCa><WhenCa live><span className="text-ok">contract live</span></WhenCa></dd></div>
          </dl>
        </div>
      </div>
    </Container>
  );
}
