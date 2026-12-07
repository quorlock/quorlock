import type { Metadata } from "next";
import { Container, Roll, Tag } from "@/components/ui";
import { CodeBlock } from "@/components/CodeBlock";
import { LINKS, PQ_DOWNLOADS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Download",
  description: "Download the Quorlock wallet, the pq terminal agent installers and the release binaries.",
};

export default function Download() {
  return (
    <Container className="max-w-5xl py-14">
      <p className="meyebrow">Download</p>
      <h1 className="mh mh--m">Get Quorlock</h1>
      <p className="mt-6 max-w-2xl text-lg text-muted">
        The wallet runs in your browser or from a single HTML file. The pq terminal agent installs as one binary, no Node needed. All of it is open source (MIT).
      </p>

      {/* Wallet */}
      <section id="wallet" className="mt-12 scroll-mt-28">
        <h2 className="text-xl font-semibold">Wallet</h2>
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="card flex flex-col p-6">
            <div><Tag tone="accent">Browser</Tag></div>
            <h3 className="mt-3 font-semibold">Open in your browser</h3>
            <p className="mt-2 text-sm text-muted">Nothing to install. Keys stay in this browser, encrypted with your password.</p>
            <a className="mpill mpill--light mt-6 self-start" href={LINKS.wallet}>
              <Roll t="Open wallet" />
            </a>
          </div>
          <div className="card flex flex-col p-6">
            <div><Tag>File</Tag></div>
            <h3 className="mt-3 font-semibold">Download the HTML file</h3>
            <p className="mt-2 text-sm text-muted">About 420 KB. Works offline for signing; needs an RPC to send. Tested in Chrome on Windows.</p>
            <a className="mpill mpill--line mt-6 self-start" href={LINKS.walletDownload} download>
              <Roll t="Download wallet.html" />
            </a>
          </div>
          <div className="card flex flex-col p-6">
            <div><Tag>Terminal</Tag></div>
            <h3 className="mt-3 font-semibold">Command-line signer</h3>
            <p className="mt-2 text-sm text-muted">The same keys and actions from your terminal, for scripts and relayers.</p>
            <div className="mt-4">
              <CodeBlock code={`cd signer && npm install\nnode sign.mjs keygen --out owner.key\nnode sign.mjs help`} />
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted">Not tested yet: Safari and Firefox. Desktop app builds are not available.</p>
      </section>

      {/* pq */}
      <section id="pq" className="mt-14 scroll-mt-28">
        <h2 className="text-xl font-semibold">pq terminal agent</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          A coding agent for your terminal that asks before every command and shows a diff before every file change.{" "}
          <a href={`${LINKS.docs}#agent-cli`} className="text-ink underline underline-offset-2">Setup guide</a>
        </p>
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[1fr_1.3fr]">
          <div className="card flex flex-col p-6">
            <div><Tag tone="accent">Recommended</Tag></div>
            <h3 className="mt-3 font-semibold">Installer</h3>
            <p className="mt-2 text-sm text-muted">
              Fetches the latest pq binary, checks its SHA-256 and adds it to your PATH. Download the script, or run it straight from a terminal.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              {PQ_DOWNLOADS.installers.map((d) => (
                <a key={d.href} className="mpill mpill--light" href={d.href} download title={d.sub}>
                  <Roll t={d.label} />
                </a>
              ))}
            </div>
            <div className="mt-5">
              <CodeBlock
                label="terminal"
                code={`# Windows (PowerShell)\nirm https://quorlock.xyz/install.ps1 | iex\n\n# macOS (Apple silicon) / Linux\ncurl -fsSL https://quorlock.xyz/install.sh | sh`}
              />
            </div>
          </div>
          <div className="card flex flex-col p-6">
            <div><Tag>Latest release</Tag></div>
            <h3 className="mt-3 font-semibold">Binaries</h3>
            <p className="mt-2 text-sm text-muted">
              One file per platform. Each has a <code className="font-mono">.sha256</code> next to it on the release page.
            </p>
            <ul className="mt-5 divide-y divide-[var(--line)] border-y border-[var(--line)] text-sm">
              {PQ_DOWNLOADS.binaries.map((b) => (
                <li key={b.file} className="flex items-center justify-between gap-4 py-3">
                  <span>{b.label}</span>
                  <a className="font-mono text-ink underline underline-offset-2" href={b.href}>
                    {b.file}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted">
              No Intel Mac build: run from source (<code className="font-mono">cd agent &amp;&amp; npm install &amp;&amp; npm link</code>).{" "}
              <a href={LINKS.pqReleases} className="text-ink underline underline-offset-2">All releases</a>
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted">A command you approve runs with your full user permissions, so read it first.</p>
      </section>

      {/* Source */}
      <section id="source" className="mt-14 scroll-mt-28">
        <h2 className="text-xl font-semibold">Source code</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Contracts, wallet, signer, SDK, pq and this site, under the MIT licence.{" "}
          <a href="https://github.com/quorlock/quorlock" className="text-ink underline underline-offset-2">github.com/quorlock/quorlock</a>
        </p>
      </section>
    </Container>
  );
}
