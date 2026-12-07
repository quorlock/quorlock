"use client";
import { useState } from "react";

type Keys = { publicKey: Uint8Array; secretKey: Uint8Array; ms: number };
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const short = (h: string, n = 48) => (h.length > n * 2 ? `${h.slice(0, n)}…${h.slice(-16)}` : h);

async function lib() {
  return (await import("@noble/post-quantum/ml-dsa.js")).ml_dsa65;
}

export function Playground() {
  const [keys, setKeys] = useState<Keys | null>(null);
  const [msg, setMsg] = useState("Send 0.001 ETH to 0x3f1c…a92e");
  const [sig, setSig] = useState<{ bytes: Uint8Array; ms: number; signedMsg: string } | null>(null);
  const [verdict, setVerdict] = useState<{ ok: boolean; ms: number; tampered: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const gen = async () => {
    setBusy("keygen");
    const m = await lib();
    const t = performance.now();
    const k = m.keygen(crypto.getRandomValues(new Uint8Array(32)));
    setKeys({ ...k, ms: performance.now() - t });
    setSig(null);
    setVerdict(null);
    setBusy(null);
  };
  const sign = async () => {
    if (!keys) return;
    setBusy("sign");
    const m = await lib();
    const t = performance.now();
    const s = m.sign(new TextEncoder().encode(msg), keys.secretKey);
    setSig({ bytes: s, ms: performance.now() - t, signedMsg: msg });
    setVerdict(null);
    setBusy(null);
  };
  const verify = async () => {
    if (!keys || !sig) return;
    const m = await lib();
    const t = performance.now();
    const ok = m.verify(sig.bytes, new TextEncoder().encode(msg), keys.publicKey);
    setVerdict({ ok, ms: performance.now() - t, tampered: msg !== sig.signedMsg });
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Step n={1} title="Generate a key pair">
        <button type="button" onClick={gen} disabled={busy !== null} className="mpill mpill--light disabled:opacity-60">
          {busy === "keygen" ? "Generating…" : keys ? "Generate a new pair" : "Generate"}
        </button>
        {keys && (
          <dl className="mt-4 space-y-3 font-mono text-xs">
            <Field k={`public key · ${keys.publicKey.length.toLocaleString()} bytes`} v={short(hex(keys.publicKey))} />
            <Field k={`secret key · ${keys.secretKey.length.toLocaleString()} bytes`} v="hidden (stays in this tab)" />
            <p className="text-muted">generated in {keys.ms.toFixed(1)} ms</p>
          </dl>
        )}
      </Step>

      <Step n={2} title="Sign a message">
        <label className="text-sm text-muted" htmlFor="msg">Message</label>
        <textarea id="msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-3 font-mono text-sm" />
        <button type="button" onClick={sign} disabled={!keys || busy !== null} className="mpill mpill--line mt-3 disabled:opacity-40">
          {busy === "sign" ? "Signing…" : "Sign"}
        </button>
        {!keys && <p className="mt-2 text-xs text-muted">Generate a key first.</p>}
        {sig && (
          <dl className="mt-4 space-y-3 font-mono text-xs">
            <Field k={`signature · ${sig.bytes.length.toLocaleString()} bytes`} v={short(hex(sig.bytes), 120)} />
            <p className="text-muted">signed in {sig.ms.toFixed(1)} ms</p>
          </dl>
        )}
      </Step>

      <Step n={3} title="Verify it">
        <p className="text-sm text-muted">Verification uses only the public key. Edit the message after signing to see a forgery fail.</p>
        <button type="button" onClick={verify} disabled={!sig} className="mpill mpill--line mt-3 disabled:opacity-40">
          Verify
        </button>
        {verdict && (
          <div role="status" className={`mt-4 rounded-lg border p-3 text-sm ${verdict.ok ? "border-ok/40 bg-ok/10 text-ok" : "border-danger/40 bg-danger/10 text-danger"}`}>
            {verdict.ok ? "✓ Valid signature" : "✕ Invalid signature"}
            <span className="block text-xs text-muted">
              {verdict.tampered ? "The message changed after signing." : "Message unchanged."} Checked in {verdict.ms.toFixed(1)} ms.
            </span>
          </div>
        )}
        <p className="mt-6 text-xs text-muted">
          On-chain, the vault runs this same check in Solidity for about 4.1M gas, on a 32-byte digest of the action instead of free text.
        </p>
      </Step>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6" aria-labelledby={`step-${n}`}>
      <p className="meyebrow !mb-3">step {n}</p>
      <h2 id={`step-${n}`} className="mb-4 mt-1 text-lg font-medium">{title}</h2>
      {children}
    </section>
  );
}

function Field({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-muted">{k}</dt>
      <dd className="mt-1 break-all rounded-md border border-line bg-black/30 p-2 text-ink/80">{v}</dd>
    </div>
  );
}
