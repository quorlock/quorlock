import type { Metadata } from "next";
import { CodeBlock } from "@/components/CodeBlock";
import { Container } from "@/components/ui";
import { BRAND, LINKS, NETWORKS, SIZES, TESTNET_CONTRACTS, MAINNET_CONTRACTS } from "@/lib/site";

export const metadata: Metadata = { title: "Guide", description: `How to use ${BRAND}: wallet, CLI, agent payments and deploying from source.` };

const TOC = [
  { id: "start", label: "Getting started" },
  { id: "wallet", label: "Create a wallet" },
  { id: "gas", label: "Fund the gas account" },
  { id: "vault", label: "Create a vault" },
  { id: "send", label: "Send" },
  { id: "allowance", label: "Agent allowance" },
  { id: "rotate", label: "Rotate the owner key" },
  { id: "backup", label: "Backup and settings" },
  { id: "cli", label: "Command line" },
  { id: "agent-cli", label: "Terminal agent (pq)" },
  { id: "x402", label: "Agent payments (x402)" },
  { id: "deploy", label: "Deploy from source" },
  { id: "network", label: "Network details" },
  { id: "privacy", label: "Privacy" },
  { id: "troubleshooting", label: "Troubleshooting" },
];

export default function Docs() {
  return (
    <Container className="grid grid-cols-1 gap-10 py-14 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:h-[calc(100vh-8rem)] lg:overflow-y-auto">
        <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Guide</p>
        <nav aria-label="Guide sections">
          <ul className="mt-3 space-y-1.5 text-sm">
            {TOC.map((t) => (
              <li key={t.id}>
                <a href={`#${t.id}`} className="text-muted hover:text-accent">
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <article className="prose-docs min-w-0 max-w-3xl">
        <p className="meyebrow">Documentation</p>
        <h1 className="mh mh--m">Guide</h1>
        <p className="text-lg">
          Everything you need to hold funds in a {BRAND} vault: the browser wallet, the command line, agent payments and your own deployment.
        </p>

        <h2 id="start">Getting started</h2>
        <p>A vault has two keys, each with one job:</p>
        <ul>
          <li>
            <b>Owner key (ML-DSA-65).</b> Signs every owner action. It never sends transactions itself. Public key {SIZES.publicKey.toLocaleString()} bytes, signature{" "}
            {SIZES.signature.toLocaleString()} bytes.
          </li>
          <li>
            <b>Gas account (ECDSA).</b> Submits transactions and pays fees. It cannot move vault funds; it only carries your signed actions to the chain.
          </li>
        </ul>
        <p>
          The fastest start: open the <a href={LINKS.wallet}>browser wallet</a>, choose testnet, and follow the steps below.
        </p>

        <h2 id="wallet">Create a wallet</h2>
        <ol>
          <li>Choose a password of at least 10 characters.</li>
          <li>Pick the network: testnet (recommended), mainnet (capped at 0.05 ETH per vault), or a custom RPC.</li>
          <li>Confirm both statements: funds at risk, and no recovery without your backup.</li>
          <li>
            <b>Download the backup</b> when asked. It is encrypted with your password (scrypt N=2<sup>17</sup>, AES-256-GCM).
          </li>
        </ol>

        <h2 id="gas">Fund the gas account</h2>
        <p>
          Copy the gas account address from the wallet and request test ETH from the <a href={LINKS.faucet}>testnet faucet</a>. A few cents of ETH
          covers dozens of owner actions.
        </p>

        <h2 id="vault">Create a vault</h2>
        <p>
          <b>Create vault</b> deploys a small clone contract that stores your public key (≈0.65M gas). Tick <b>Register the key</b> to pay ≈24.5M gas
          once; owner actions then cost ≈4.1M gas instead of ≈21.6M. Anyone can pay for a registration; it grants no control.
        </p>
        <p>
          The <b>existing verifier</b> field is optional. Leave it empty to use the default verifier of the factory.
        </p>

        <h2 id="send">Send</h2>
        <p>
          Enter a recipient and an amount in ETH or USDG and press <b>Review</b>. The wallet builds the action, computes the digest locally, checks it
          against the vault&apos;s own <code>hashExecute</code>, signs it and checks the signature before showing you:
        </p>
        <ul>
          <li>the digest, the nonce and the deadline (30 minutes);</li>
          <li>the signature size;</li>
          <li>the estimated gas and fee, paid by your gas account.</li>
        </ul>
        <p>
          <b>Sign and send</b> submits it. If the call reverts, the whole transaction reverts and the nonce is not used.
        </p>

        <h2 id="allowance">Agent allowance</h2>
        <p>
          An allowance lets one ordinary address spend one asset up to a daily limit until an end date (1 to 365 days). The limit resets at 00:00 UTC.
          There is one allowance per vault; setting a new one replaces the old. <b>Revoke allowance</b> removes it immediately.
        </p>
        <p>On mainnet the wallet refuses ETH allowances above 0.05 ETH per day.</p>

        <h2 id="rotate">Rotate the owner key</h2>
        <p>
          Rotation generates a new ML-DSA-65 key, saves it encrypted <i>before</i> sending, and signs the switch with the current key. The vault keeps
          its address, balances and allowance. Download a new backup right after: older backups no longer control the vault.
        </p>

        <h2 id="backup">Backup and settings</h2>
        <ul>
          <li><b>Download backup</b>: the encrypted wallet file. Keep copies offline.</li>
          <li><b>RPC URL</b>: any endpoint for the same chain id.</li>
          <li><b>Vault factory / USDG token</b>: contract addresses for custom deployments.</li>
          <li><b>ETH price</b>: optional, only to show fees in USD. The wallet never fetches prices.</li>
          <li><b>Lock</b>: clears keys from memory (also after 15 minutes idle). <b>Remove from this device</b> deletes the local copy.</li>
        </ul>

        <h2 id="cli">Command line</h2>
        <p>The CLI uses the same key format and the same actions, for scripts, servers and relayers.</p>
        <CodeBlock
          label="terminal"
          code={`cd signer && npm install
export RPC_URL=${NETWORKS.testnet.rpc}
export GAS_PRIVATE_KEY=0x...   # testnet gas account
export FACTORY=0x92c695910cE69995eE830Cf61EC970F25e27AcE2   # testnet factory (mainnet: 0x55e5DDc6245A9b8eaD08d659A77c10bA3B3F0fdA)

node sign.mjs keygen --out owner.key --pk-out owner.pk
node sign.mjs create-vault --key owner.key --register
node sign.mjs fund --vault 0xVAULT --value 0.01
node sign.mjs send --key owner.key --vault 0xVAULT --to 0xBOB --value 0.001
node sign.mjs allowance-set --key owner.key --vault 0xVAULT --agent 0xAGENT --asset eth --daily 0.001 --days 30
node sign.mjs info --vault 0xVAULT`}
        />
        <p>
          Add <code>--relay-only --out action.json</code> to any owner action to produce a signed payload; anyone can submit it with{" "}
          <code>node sign.mjs relay --payload action.json</code>, and nobody can change it.
        </p>

        <h2 id="agent-cli">Terminal agent (pq)</h2>
        <p>
          <code>pq</code> is a coding agent for your terminal. It reads, searches and edits files and runs commands in the current folder, using
          the model you pick. Every shell command asks for approval, and every file change is shown as a diff first (unless <code>/auto on</code>).
        </p>
        <CodeBlock
          label="terminal"
          code={`# macOS (Apple silicon) or Linux
curl -fsSL https://quorlock.xyz/install.sh | sh

# Windows (PowerShell)
irm https://quorlock.xyz/install.ps1 | iex

export ANTHROPIC_API_KEY=...   # or OPENAI_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, NVIDIA_API_KEY
cd ../my-project
pq                             # interactive
pq -p "explain PQVault.execute"  # one request, then exit`}
        />
        <ul>
          <li><b>/providers</b> lists providers and whether each is ready; <b>/providers ollama</b> switches.</li>
          <li><b>/model</b> lists the provider&apos;s models; <b>/model openai:gpt-5</b> sets provider and model.</li>
          <li><b>/key &lt;provider&gt;</b> saves a key to <code>~/.pq/config.json</code> (unencrypted, owner-only). Environment variables win.</li>
          <li><b>/fallback openai ollama</b> tries those in order when the active provider fails.</li>
          <li><b>/auto on</b> applies file edits without asking. Shell commands always ask.</li>
        </ul>
        <p>
          Prefer to download? Get <a href="/install.ps1" download>install.ps1</a> or <a href="/install.sh" download>install.sh</a>, or a
          binary directly from the <a href="https://github.com/quorlock/quorlock/releases/latest">latest release</a> (
          <code>pq-windows-x64.exe</code>, <code>pq-macos-arm64</code>, <code>pq-linux-x64</code>, <code>pq-linux-arm64</code>).
        </p>
        <p>
          <code>npm run build</code> produces a standalone binary per OS. The installers download the latest binary from
          the <a href="https://github.com/quorlock/quorlock/releases">GitHub releases</a> and refuse it if its SHA-256 does not match. On an Intel Mac,
          run it from source: <code>cd agent &amp;&amp; npm install &amp;&amp; npm link</code>. A command you approve runs
          with your full user permissions, so read it first.
        </p>

        <h2 id="x402">Agent payments (x402)</h2>
        <p>
          The SDK wraps <code>fetch</code>: when an API answers <code>402 Payment Required</code>, the agent pays from the vault allowance and retries
          with a proof. It refuses payees outside the allow-list and prices above your cap.
        </p>
        <CodeBlock
          label="agent.js"
          code={`import { createPayingFetch } from "quorlock-x402";

const payingFetch = createPayingFetch({
  publicClient,
  walletClient,                      // the agent's ECDSA account
  vault: "0xVAULT",
  allowList: ["0xMERCHANT"],
  maxPerPayment: parseEther("0.001"),
});
const res = await payingFetch("https://api.example.com/quote");`}
        />
        <CodeBlock
          label="server.js"
          code={`import { requirePayment, ETH } from "quorlock-x402";

app.get("/quote",
  requirePayment({ publicClient, payTo: "0xMERCHANT", asset: ETH,
                   amount: parseEther("0.0001"), implementation: "0xIMPL" }),
  (req, res) => res.json({ paidBy: req.x402.vault }));`}
        />
        <p>
          The scheme is <code>pqvault-allowance</code>, carried in the standard x402 envelope. The server accepts a payment only if the payer is a
          genuine vault clone, the <code>AgentPayment</code> event matches, the transaction is fresh and unused, and the proof is signed by the paying
          agent. It is not the EIP-3009 <code>exact</code> scheme, so generic facilitators will not settle it.
        </p>

        <h2 id="deploy">Deploy from source</h2>
        <CodeBlock
          label="contracts"
          code={`git clone https://github.com/quorlock/quorlock && cd quorlock/contracts
forge test                                   # 46 tests with real ML-DSA signatures
PRIVATE_KEY=0x... forge script script/DeployVault.s.sol \\
  --rpc-url ${NETWORKS.testnet.rpc} --broadcast --slow`}
        />
        <p>
          Source: <a href="https://github.com/quorlock/quorlock">github.com/quorlock/quorlock</a> (MIT licence). The script deploys the verifier, the vault implementation and the factory. Put the factory address in the wallet&apos;s settings (or in{" "}
          <code>wallet/src/deployments.js</code> before building) and in <code>FACTORY</code> for the CLI.
        </p>

        <h2 id="network">Network details</h2>
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Testnet</th>
              <th>Mainnet</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Chain id</td><td>{NETWORKS.testnet.chainId}</td><td>{NETWORKS.mainnet.chainId}</td></tr>
            <tr><td>RPC</td><td><code>{NETWORKS.testnet.rpc}</code></td><td><code>{NETWORKS.mainnet.rpc}</code></td></tr>
            <tr><td>Explorer</td><td><a href={NETWORKS.testnet.explorer}>explorer.testnet…</a></td><td><a href={NETWORKS.mainnet.explorer}>blockscout</a></td></tr>
            <tr><td>Faucet</td><td><a href={LINKS.faucet}>faucet.testnet…</a></td><td>-</td></tr>
            <tr><td>USDG</td><td><code>0x7E95…802F</code></td><td>-</td></tr>
            {(["factory", "verifier", "implementation"] as const).map((k) => (
              <tr key={k}>
                <td>{{ factory: "Vault factory", verifier: "ML-DSA verifier", implementation: "Vault implementation" }[k]}</td>
                {([[NETWORKS.testnet.explorer, TESTNET_CONTRACTS[k]], [NETWORKS.mainnet.explorer, MAINNET_CONTRACTS[k]]] as const).map(([ex, a]) => (
                  <td key={ex}><a href={`${ex}/address/${a}`}><code>{a.slice(0, 6)}…{a.slice(-4)}</code></a></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        <h2 id="privacy">Privacy</h2>
        <p>
          No accounts and no analytics. Keys never leave your browser or machine. The wallet talks only to the RPC you choose. This site&apos;s cost
          calculator asks the public mainnet RPC for the gas price; fonts are served from this site.
        </p>

        <h2 id="troubleshooting">Troubleshooting</h2>
        <table>
          <thead>
            <tr><th>Message</th><th>What it means</th></tr>
          </thead>
          <tbody>
            <tr><td><code>BadSignature</code></td><td>Wrong key, wrong chain, a changed field, or the nonce moved on. Prepare and sign again.</td></tr>
            <tr><td><code>Expired</code></td><td>The 30-minute deadline passed before submission. Sign again.</td></tr>
            <tr><td><code>InsufficientGas</code></td><td>The submitter sent too little gas for the signed call. Resubmit with more gas.</td></tr>
            <tr><td><code>DailyLimitExceeded</code></td><td>The agent hit today&apos;s limit. It resets at 00:00 UTC.</td></tr>
            <tr><td>Gas account has no ETH</td><td>Fund it from the faucet (testnet) or another wallet.</td></tr>
            <tr><td>Digest does not match</td><td>The vault address or the RPC&apos;s chain is wrong. Check settings.</td></tr>
          </tbody>
        </table>
      </article>
    </Container>
  );
}
