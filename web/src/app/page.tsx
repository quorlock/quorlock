import "./home.css";
import { Button, Roll, Tag, fmtGas } from "@/components/ui";
import { CodeBlock } from "@/components/CodeBlock";
import { SignDemo } from "@/components/landing/SignDemo";
import { CostCalculator } from "@/components/landing/CostCalculator";
import { Pricing } from "@/components/landing/Pricing";
import { HomeMotion } from "@/components/home/HomeMotion";
import { CaPill } from "@/components/SiteLinks";
import { BRAND, GAS, LINKS, SIZES, TEST_COUNTS } from "@/lib/site";

const totalTests = TEST_COUNTS.solidity + TEST_COUNTS.e2e + TEST_COUNTS.walletUi;

export default function Home() {
  return (
    <div className="home">
      <Loader />
      <Hero />
      <Infra />
      <Tube />
      <Numbers />
      <Capabilities />
      <HowItWorks />
      <TechStrip />
      <AccessLevels />
      <Words />
      <UseCases />
      <section className="msec msec--line" id="costs" data-theme="dark">
        <div className="mwrap">
          <Head eyebrow="Costs" title="What each action costs" intro="Measured gas for every vault action, priced at the network's current gas price. Register your key once and everyday actions get about five times cheaper." />
          <div data-fade>
            <CostCalculator />
          </div>
        </div>
      </section>
      <Limits />
      <PricingSection />
      <Agent />
      <Download />
      <Faq />
      <HomeMotion />
    </div>
  );
}

/** Section heading in the split layout: eyebrow and title left, intro right. */
function Head({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className={`mhead ${intro ? "mhead--split" : ""}`}>
      <div>
        <p className="meyebrow">{eyebrow}</p>
        <h2 className="mh mh--m" data-split>
          {title}
        </h2>
      </div>
      {intro && (
        <p className="mp" data-fade>
          {intro}
        </p>
      )}
    </div>
  );
}

const Mark = ({ className }: { className: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={className} src="/brand/mark.svg" alt="" aria-hidden="true" />
);

// ------------------------------------------------------------------ loader + hero

function Loader() {
  return (
    <>
      <noscript>
        <style>{`.loader{display:none}`}</style>
      </noscript>
      <div className="loader" id="loader" aria-hidden="true">
        <Mark className="loader__mark" />
        <div className="loader__bar">
          <span id="loaderBar" />
        </div>
        <div className="loader__num">
          <span id="loaderNum">0</span>%
        </div>
      </div>
    </>
  );
}

function Hero() {
  return (
    <section className="hero3d" id="hero" data-theme="dark">
      <div className="hero3d__pin">
        <Mark className="hero3d__fallback" />
        <canvas className="hero3d__canvas" id="heroCanvas" aria-hidden="true" />
        <div className="hero3d__fade" />
        <div className="hero3d__copy">
          <p className="meyebrow" data-fade>
            ML-DSA-65 · FIPS 204 · Live on Robinhood Chain
          </p>
          <h1 className="mh mh--xl">
            Your keys, ready
            <br />
            for the quantum era.
          </h1>
          <div className="hero3d__ca" data-fade>
            <CaPill />
          </div>
          <div className="hero3d__cta" data-fade>
            <a className="mpill mpill--ghost" href="#how">
              <Roll t="See how it works" />
            </a>
            <a className="mpill mpill--light" href={LINKS.wallet}>
              <Roll t="Open the wallet" />
            </a>
          </div>
        </div>
        <div className="hero3d__scroll" data-fade>
          <span />
          Scroll
        </div>
      </div>
    </section>
  );
}

function Infra() {
  return (
    <section className="infra" id="infra" data-theme="dark">
      <div className="infra__copy">
        <h2 className="mh mh--l" data-split>
          Signed in your browser.
          <br />
          Checked on-chain.
        </h2>
        <p className="mp" data-fade>
          {BRAND} is a smart vault whose owner key is a NIST post-quantum signature. You sign in your browser; the vault contract checks the signature itself, on-chain, before
          anything moves.
        </p>
        <a className="mpill mpill--light" href={LINKS.wallet} data-fade>
          <Roll t="Open the wallet" />
        </a>
        <p className="infra__note" data-fade>
          Free on testnet. No account, no sign-up, no analytics.
        </p>
      </div>
      <div className="infra__globe" aria-hidden="true">
        <canvas id="globeCanvas" />
        <div className="toast3d" style={{ ["--x" as string]: "18%", ["--y" as string]: "38%" }} data-toast>
          <span className="ck" />
          Signature verified · ML-DSA-65
        </div>
        <div className="toast3d" style={{ ["--x" as string]: "70%", ["--y" as string]: "22%" }} data-toast>
          <span className="ck" />
          Relayer submitted, nothing changed
        </div>
        <div className="toast3d" style={{ ["--x" as string]: "62%", ["--y" as string]: "62%" }} data-toast>
          <span className="ck" />
          Agent paid over x402
        </div>
        <div className="toast3d" style={{ ["--x" as string]: "26%", ["--y" as string]: "72%" }} data-toast>
          <span className="ck" />
          Owner key rotated, same address
        </div>
      </div>
    </section>
  );
}

function Tube() {
  return (
    <section className="tube" id="tube" data-theme="dark">
      <div className="tube__pin">
        <canvas id="tubeCanvas" aria-hidden="true" />
        <div className="tube__copy">
          <h2 className="mh mh--l" data-split>
            A {SIZES.signature.toLocaleString()}-byte signature,
            <br />
            verified by the contract
          </h2>
          <a className="mpill mpill--light" href="#how" data-fade>
            <Roll t="See how it works" />
          </a>
        </div>
      </div>
    </section>
  );
}

const FLOW = ["3,309 B", "1,952 B", "ML-DSA-65", "FIPS 204", "NIST L3", "SHAKE256", "NTT", "4.1M gas", "74k gas", "Chain 46630", "Chain 4663", "x402", "EIP-1167", "0x3f1c…a92e"];

function Numbers() {
  const stats = [
    { v: "NIST L3", k: "ML-DSA-65, FIPS 204" },
    { v: `≈${fmtGas(GAS[0].gas)}`, k: "gas per owner action (key registered)" },
    { v: `${SIZES.signature.toLocaleString()} B`, k: "signature, checked by the contract" },
    { v: `${totalTests}`, k: "automated tests: contracts, CLI, wallet" },
  ];
  return (
    <section className="numbers" id="numbers" data-theme="light">
      <div className="numbers__pin">
        {[0, 1].map((side) => (
          <div key={side} className={`numbers__col numbers__col--${side ? "r" : "l"}`} aria-hidden="true">
            {Array.from({ length: 16 }, (_, i) => (
              <span key={i} data-phase={i / 16}>
                {FLOW[(i * 5 + side * 7) % FLOW.length]}
              </span>
            ))}
          </div>
        ))}
        <div className="numbers__center">
          <h2 className="mh mh--l" data-split>
            Signed once.
            <br />
            Checked every time.
          </h2>
          <dl className="numbers__stats" data-fade>
            {stats.map((s) => (
              <div key={s.k}>
                <dt>{s.v}</dt>
                <dd>{s.k}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ product

function Capabilities() {
  const caps = [
    { t: "A post-quantum owner key", d: "The key that controls the vault is ML-DSA-65, a lattice signature standardised by NIST. A quantum computer that breaks ECDSA does not break it.", k: "1,952-byte public key" },
    { t: "Verified by the contract, not a server", d: "Signature checking runs in Solidity: SHAKE, NTT, decoding, hints, all on-chain. No oracle, no precompile, no trusted backend.", k: "pure on-chain check" },
    { t: "A budget for your AI agent", d: "Give an agent its own ordinary key with a daily limit, one asset and an end date. It pays APIs over x402; you revoke it with one signature.", k: `≈${fmtGas(74_000)} gas per payment` },
    { t: "Rotate without moving", d: "Replace the owner key whenever you want. Same address, same balances, same allowance. Signatures from the old key simply stop working.", k: "one signed action" },
  ];
  return (
    <section className="msec" id="product" data-theme="dark">
      <div className="mwrap">
        <Head eyebrow="What you get" title="Hard to forge. Easy to use." intro="Four building blocks, each usable from the browser wallet, the CLI or your own code." />
        <div className="feat4">
          {caps.map((c, i) => (
            <article key={c.t} data-fade>
              <span className="n">0{i + 1}</span>
              <h3>{c.t}</h3>
              <p>{c.d}</p>
              <span className="k">{c.k}</span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { t: "Sign a digest", d: "Your browser hashes the action (target, amount, data, gas limit, deadline, nonce, chain and vault) into 32 bytes and signs it with ML-DSA-65." },
    { t: "Anyone submits it", d: "Your own gas account or a relayer sends the transaction. Whoever submits pays the fee, but cannot change a single field." },
    { t: "The vault checks it", d: `The contract verifies the ${SIZES.signature.toLocaleString()}-byte signature against the public key it stores as contract code.` },
    { t: "It runs, exactly as signed", d: "The call gets precisely the signed gas, the nonce moves forward, and the same signature can never be replayed." },
  ];
  return (
    <section className="msec msec--line" id="how" data-theme="dark">
      <div className="mwrap">
        <Head eyebrow="How it works" title="From signature to settlement" intro="Four steps, and only the first one needs your key." />
        <ol className="steps4">
          {steps.map((s, i) => (
            <li key={s.t} data-fade>
              <span>0{i + 1}</span>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
        <div className="demo2">
          <div>
            <p className="meyebrow">Live in this browser</p>
            <h3 className="mh mh--s" data-split>
              A real signature,
              <br />
              made right here
            </h3>
            <p className="mp mt-5" data-fade>
              A fresh ML-DSA-65 key pair signs a random digest on your device, then it is verified with the same ML-DSA-65 algorithm the vault runs on-chain. The
              on-chain part is described, not sent.
            </p>
            <div className="mt-8 flex flex-wrap gap-2" data-fade>
              <Button href={LINKS.docs} variant="ghost">
                Read the guide →
              </Button>
              <Button href={LINKS.try} variant="ghost">
                Open the playground
              </Button>
            </div>
          </div>
          <div data-fade>
            <SignDemo />
          </div>
        </div>
      </div>
    </section>
  );
}

function TechStrip() {
  const tech = ["ML-DSA-65", "SHAKE128/256 in Solidity", "Robinhood Chain", "Arbitrum Nitro", "Foundry", "viem", "@noble/post-quantum", "x402"];
  return (
    <div className="marquee">
      <ul className="marquee__track" aria-label="Built with">
        {[0, 1].map((copy) =>
          tech.map((t) => (
            <li key={`${copy}-${t}`} className="flex items-center gap-[2.2rem]" aria-hidden={copy === 1 ? true : undefined}>
              <span>{t}</span>
              <i />
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

function AccessLevels() {
  const levels = [
    { t: "Owner key", who: "ML-DSA-65", d: "Can do anything: send any amount, call any contract, change settings. Its public key lives in the vault as contract code." },
    { t: "Key rotation", who: "owner-signed", d: "Swaps in a new owner key. The vault keeps its address; signatures made with the old key stop working at once." },
    { t: "Agent allowance", who: "ECDSA key", d: "One asset, a daily limit that resets at 00:00 UTC, an end date of 1 to 365 days. One allowance per vault, revocable any time." },
    { t: "Relayers", who: "anyone", d: "Can submit your signed actions and pay the gas. They cannot alter the amount, the receiver, the data or the gas limit." },
  ];
  return (
    <section className="cine" id="access" data-theme="dark">
      <div className="cine__bg" aria-hidden="true">
        <div className="cine__light" />
        <div className="cine__light cine__light--2" />
        <div className="cine__grain" />
      </div>
      <div className="cine__in">
        <div className="cine__head">
          <p className="meyebrow">Access levels</p>
          <h2 className="mh mh--l" data-split>
            One vault,
            <br />
            four kinds
            <br />
            of access
          </h2>
          <p className="mp" data-fade>
            Each level can do exactly one thing, and the contract enforces it.
          </p>
        </div>
        <div className="sentry">
          <div className="radar" aria-hidden="true">
            <div className="radar__ring" />
            <div className="radar__ring" />
            <div className="radar__ring" />
            <div className="radar__ring" />
            <div className="radar__cross" />
            <div className="radar__sweep" />
            <i className="radar__blip" style={{ left: "66%", top: "24%", ["--d" as string]: ".6s" }} />
            <i className="radar__blip" style={{ left: "79%", top: "66%", ["--d" as string]: "2.6s" }} />
            <i className="radar__blip" style={{ left: "34%", top: "68%", ["--d" as string]: "4.2s" }} />
            <i className="radar__blip" style={{ left: "22%", top: "30%", ["--d" as string]: "5.1s" }} />
            <Mark className="radar__mark" />
          </div>
          <div className="levels" data-fade>
            <div className="levels__hd">
              <span>
                <i className="levels__dot" />
                Enforced by the vault
              </span>
              <span>4 levels</span>
            </div>
            <ol>
              {levels.map((l, i) => (
                <li key={l.t}>
                  <h3>{l.t}</h3>
                  <span className={`levels__tag ${i === 0 ? "is-hot" : ""}`}>{l.who}</span>
                  <p>{l.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

function Words() {
  return (
    <section className="words" id="words" data-theme="dark" aria-hidden="true">
      <div className="words__pin">
        <Mark className="words__mark" />
        <div className="words__stack">
          <span>Post-quantum key</span>
          <span>On-chain check</span>
          <span>Capped agents</span>
          <span>Rotate anytime</span>
        </div>
        <div className="words__big">
          <span className="is-on">Hard to forge</span>
          <span>Nothing to trust</span>
          <span>Agents on a budget</span>
          <span>Same address, new key</span>
        </div>
      </div>
    </section>
  );
}

function UseCases() {
  const cases = [
    { t: "AI agents that pay their own way", d: "An agent gets a capped allowance and pays per request with x402. A leaked agent key can lose at most what is left of today's limit." },
    { t: "Holdings you plan to keep for years", d: "Signatures recorded today should still be safe when large quantum computers arrive. Your owner key is built for that horizon." },
    { t: "Sign now, let someone else submit", d: "Hand a signed action to a relayer or a friend. They pay the gas; the vault guarantees they can't change what you signed." },
  ];
  return (
    <section className="made" id="use-cases" data-theme="light">
      <div className="mwrap">
        <p className="meyebrow">Use cases</p>
        <h2 className="mh mh--m" data-split>
          Built for the long run,
          <br />
          and for agents
        </h2>
        <ol className="made__list">
          {cases.map((c, i) => (
            <li key={c.t} className={i === 0 ? "is-on" : ""}>
              <span className="n">0{i + 1}</span>
              <h3>{c.t}</h3>
              <span className="d">{c.d}</span>
            </li>
          ))}
        </ol>
        <div className="made__code" data-fade>
          <span className="hidden sm:block" />
          <div>
            <CodeBlock
              label="agent pays an API over x402"
              code={`const payingFetch = createPayingFetch({\n  vault, walletClient: agent,\n  allowList: [merchant],\n  maxPerPayment: parseEther("0.001"),\n});\nawait payingFetch("https://api.example.com/quote");`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function Limits() {
  const limits = [
    { t: "The chain itself still uses ECDSA", d: "Transactions, fees and the sequencer use classic cryptography. Your vault's owner check is post-quantum; the network around it is not yet." },
    { t: "The agent key is an ordinary key", d: "That is why it gets a limit, an end date and a single asset. Keep allowances small." },
    { t: "No recovery for a lost owner key", d: "There is no admin, no reset and no support desk that can move your funds. Keep the encrypted backup and the password." },
    { t: "Code could lose funds", d: "The contracts are tested but not audited. Use testnet, or small amounts on the capped mainnet." },
  ];
  const status = [
    { k: "Testnet (chain 46630)", v: "Live", tone: "ok" },
    { k: "Mainnet (chain 4663)", v: "Live, ≤0.05 ETH per vault", tone: "warn" },
    { k: "Source code", v: "Public, MIT licence", tone: "ok" },
    { k: "Independent audit", v: "Not yet", tone: "warn" },
    { k: "Token", v: "Proposed, not launched", tone: "muted" },
  ];
  return (
    <section className="msec msec--line" id="limits" data-theme="dark">
      <div className="mwrap">
        <Head eyebrow="Limits" title={`What ${BRAND} does not protect`} intro="Knowing the edges matters more than any feature list." />
        <div className="cells cells--limits" data-fade>
          {limits.map((l, i) => (
            <article key={l.t} className="cell">
              <div className="cell__top">
                <span>Limit</span>
                <span>0{i + 1}</span>
              </div>
              <h3>{l.t}</h3>
              <p>{l.d}</p>
            </article>
          ))}
          <article className="cell cell--status">
            <div className="cell__top">
              <span>Status</span>
              <span className="h-1.5 w-1.5 rounded-full bg-ok shadow-[0_0_0_4px_rgb(154_215_177/0.15)]" />
            </div>
            <dl className="cell__spec mt-auto">
              {status.map((s) => (
                <div key={s.k}>
                  <dt>{s.k}</dt>
                  <dd className={s.tone === "ok" ? "text-ok" : s.tone === "warn" ? "text-warn" : "text-muted"}>{s.v}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </div>
    </section>
  );
}

function PricingSection() {
  return (
    <section id="pricing" data-theme="dark">
      <div className="lamp">
        <div className="lamp__bg" aria-hidden="true">
          <div className="lamp__glow" />
          <Mark className="lamp__mark" />
          <div className="lamp__table" />
        </div>
        <div className="lamp__copy">
          <p className="meyebrow" data-fade>
            Pricing
          </p>
          <h2 className="mh mh--l" data-split>
            Free to use.
            <br />
            Pay only for gas.
          </h2>
          <p className="mp" data-fade>
            The wallet, the contracts and the SDK are free. Paid plans will add a hosted relayer and alerts.
          </p>
        </div>
      </div>
      <div className="mwrap pricing__plans" data-fade>
        <Pricing />
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ agent, download, faq

function Agent() {
  return (
    <section className="msec msec--line" id="agent" data-theme="dark">
      <div className="mwrap">
        <Head
          eyebrow="Terminal agent"
          title="An AI coding agent in your terminal"
          intro="A command-line agent that reads, edits and runs commands in your project, with your choice of model. It asks before every command and shows a diff before every file change."
        />
        <div className="cells grid-cols-1 md:grid-cols-[1fr_1.2fr]" data-fade>
          <div className="cell">
            <div className="cell__top">
              <Tag tone="accent">v0.1.0</Tag>
              <span>pq</span>
            </div>
            <ul className="mt-2 space-y-2 text-sm text-muted">
              <li>• Anthropic, Gemini, OpenAI, OpenRouter, NVIDIA, local Ollama or any OpenAI-compatible server</li>
              <li>• Every shell command needs your approval, always</li>
              <li>
                • File edits appear as diffs; <code className="font-mono text-ink">/auto on</code> to skip
              </li>
              <li>• Stays inside the project folder</li>
              <li>
                • <code className="font-mono text-ink">/model</code>, <code className="font-mono text-ink">/providers</code>, <code className="font-mono text-ink">/key</code>,{" "}
                <code className="font-mono text-ink">/fallback</code>, <code className="font-mono text-ink">/auto</code>, <code className="font-mono text-ink">/clear</code>
              </li>
            </ul>
            <p className="mt-auto pt-4 text-xs text-muted">
              One file, no Node needed: Windows, Linux, and Apple-silicon Macs. On Windows: <code className="font-mono">irm quorlock.xyz/install.ps1 | iex</code>.{" "}
<a href={`${LINKS.download}#pq`} className="text-ink underline underline-offset-2">
                Download
              </a>{" "}
              ·{" "}
              <a href="/docs/#agent-cli" className="text-ink underline underline-offset-2">
                Setup guide
              </a>
            </p>
          </div>
          <div className="cell">
            <CodeBlock
              label="terminal"
              code={`$ curl -fsSL quorlock.xyz/install.sh | sh\n$ cd my-project && pq\n› add a test for the allowance reset\n● edit test/PQVault.t.sol\n? Apply: Edit test/PQVault.t.sol (+18 −0)? [y/n/a]`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function Download() {
  return (
    <section className="msec msec--line" id="download" data-theme="dark">
      <div className="mwrap">
        <Head eyebrow="Download" title="One file. Any browser." intro="The wallet is a single self-contained HTML file. Open it from this site, or download it and run it from your own disk." />
        <div className="cells cells--3" data-fade>
          <article className="cell">
            <div className="cell__top">
              <span>Browser</span>
              <span>01</span>
            </div>
            <h3>Open in your browser</h3>
            <p>Nothing to install. Keys stay in this browser, encrypted with your password.</p>
            <a className="mpill mpill--light mt-6" href={LINKS.wallet}>
              <Roll t="Open wallet" />
            </a>
          </article>
          <article className="cell">
            <div className="cell__top">
              <span>File</span>
              <span>02</span>
            </div>
            <h3>Download the HTML file</h3>
            <p>About 420 KB. Works offline for signing; needs an RPC to send. Tested in Chrome on Windows.</p>
            <a className="mpill mpill--line mt-6" href={LINKS.walletDownload} download>
              <Roll t="Download wallet.html" />
            </a>
          </article>
          <article className="cell">
            <div className="cell__top">
              <span>Terminal</span>
              <span>03</span>
            </div>
            <h3>Command line</h3>
            <p>The same keys and actions from your terminal, for scripts and relayers.</p>
            <CodeBlock code={`cd signer && npm install\nnode sign.mjs keygen --out owner.key\nnode sign.mjs help`} />
          </article>
        </div>
        <p className="mt-6 text-sm text-muted">Not tested yet: Safari and Firefox. Desktop app builds are not available.</p>

        <div className="mt-8 flex flex-wrap items-center gap-4" data-fade>
          <a className="mpill mpill--light" href={LINKS.download}>
            <Roll t="All downloads" />
          </a>
          <span className="text-sm text-muted">Wallet, pq installers for Windows, macOS and Linux, and release binaries.</span>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const groups: [string, [string, string][]][] = [
    [
      "Getting started",
      [
        ["Do I need an account?", "No. There is no sign-up and no server that knows who you are. The wallet stores your keys in your own browser."],
        ["Where are my keys kept?", "In your browser's local storage, encrypted with your password (scrypt, then AES-256-GCM). The backup file is the same encrypted blob."],
        ["What if I lose my password or my computer?", "With the backup file and the password you can restore anywhere. Without both, nobody can recover the wallet, including us."],
      ],
    ],
    [
      "Network & costs",
      [
        ["Why do I need a separate gas account?", "The network only accepts fees from ordinary ECDSA accounts. The gas account pays fees and nothing else: it cannot move vault funds."],
        ["Which network does it use?", "Robinhood Chain testnet (free test ETH from the faucet) and a capped mainnet. Any EVM chain works with a custom RPC and your own deployment."],
        ["How much does it cost?", "The software is free. You pay gas: about 4.1M gas per owner action once your key is registered, and about 0.65M gas to create a vault."],
      ],
    ],
    [
      "Agents & safety",
      [
        ["What can an agent allowance do?", "Spend one asset, up to a daily limit, until its end date, and nothing else. It cannot change settings, rotate keys or exceed the limit."],
        ["What happens when I rotate my key?", "A new ML-DSA-65 key takes over the same vault. Download a fresh backup afterwards: the old backup's key no longer controls the vault."],
        ["Is it audited?", "Not yet. The verifier is tested against the reference library with real signatures, so use small amounts."],
        ["Is the code public?", "Yes. Contracts, wallet, command-line tool, SDK and this site are on GitHub at github.com/quorlock/quorlock under the MIT licence. You can read the verifier, run the tests and deploy your own copy."],
      ],
    ],
  ];
  return (
    <section className="faq" id="faq" data-theme="light">
      <div className="mwrap">
        <div className="faq__head">
          <h2 className="mh mh--m" data-split>
            Questions,
            <br />
            answered
          </h2>
          <span className="faq__count" id="faqCount">
            09
          </span>
        </div>
        {groups.map(([title, qa]) => (
          <div key={title} className="faq__group">
            <h3>{title}</h3>
            <div className="acc">
              {qa.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
