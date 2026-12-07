"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

type Demo = { digest: string; sig: string; sigBytes: number; pkBytes: number; ms: number; ok: boolean };

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const STEPS = ["Digest", "Sign", "Submit", "Verify"] as const;

/**
 * A real ML-DSA-65 key pair and signature, made in the visitor's browser with @noble/post-quantum.
 * The on-chain part (gas, relayer) is described, not executed.
 */
export function SignDemo() {
  const [demo, setDemo] = useState<Demo | null>(null);
  const [tick, setTick] = useState(0);
  const reduce = useReducedMotion();
  const step = reduce ? 3 : tick;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
      const seed = crypto.getRandomValues(new Uint8Array(32));
      const { publicKey, secretKey } = ml_dsa65.keygen(seed);
      const digest = crypto.getRandomValues(new Uint8Array(32));
      const t0 = performance.now();
      const sig = ml_dsa65.sign(digest, secretKey);
      const ms = performance.now() - t0;
      const ok = ml_dsa65.verify(sig, digest, publicKey);
      if (!cancelled) setDemo({ digest: hex(digest), sig: hex(sig), sigBytes: sig.length, pkBytes: publicKey.length, ms, ok });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setTick((s) => (s + 1) % 4), 1800);
    return () => clearInterval(t);
  }, [reduce]);

  return (
    <div className="card relative min-w-0 overflow-hidden p-5 font-mono text-[12.5px]">
      <div className="flex items-center justify-between">
        <span className="text-muted">signed in this browser · verified by the vault</span>
        <span className="rounded border border-line-strong px-1.5 py-0.5 text-[10px] text-muted">testnet</span>
      </div>

      <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Signing steps">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`rounded-md border px-2 py-1 text-center text-[11px] transition-colors ${
              i <= step ? "border-accent/50 bg-accent/10 text-accent" : "border-line text-muted"
            }`}
          >
            {s}
          </li>
        ))}
      </ol>

      <dl className="mt-4 space-y-2.5">
        <Row k="action" v="send 0.001 ETH → 0x3f1c…a92e" />
        <Row k="valid for" v="30 min · nonce 0" />
        <Row k="digest" v={demo ? `0x${demo.digest.slice(0, 20)}…${demo.digest.slice(-6)}` : "…"} />
        <div className="rounded-lg border border-line bg-black/30 p-2.5">
          <div className="flex justify-between text-muted">
            <span>ML-DSA-65 signature</span>
            <span className="text-ink">{demo ? `${demo.sigBytes.toLocaleString()} bytes` : "…"}</span>
          </div>
          <AnimatePresence mode="wait">
            <motion.p
              key={step >= 1 ? "sig" : "empty"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-1.5 break-all leading-snug text-ink/70"
            >
              {step >= 1 && demo ? `${demo.sig.slice(0, 132)}…` : "waiting for signature…"}
            </motion.p>
          </AnimatePresence>
        </div>
        <Row k="public key" v={demo ? `${demo.pkBytes.toLocaleString()} bytes, stored as contract code` : "…"} />
        <Row k="gas (key registered)" v="≈4.1M · paid by a relayer or your gas account" />
      </dl>

      <div
        className={`mt-4 flex items-center justify-between rounded-lg border px-3 py-2 transition-colors ${
          step === 3 && demo?.ok ? "border-ok/40 bg-ok/10 text-ok" : "border-line text-muted"
        }`}
      >
        <span>{step === 3 && demo?.ok ? "✓ signature valid" : "verifying…"}</span>
        <span className="text-[11px] text-muted">{demo ? `signed in ${demo.ms.toFixed(1)} ms` : ""}</span>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className="truncate text-right text-ink/90">{v}</dd>
    </div>
  );
}
