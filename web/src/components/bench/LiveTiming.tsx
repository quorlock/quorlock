"use client";
import { useState } from "react";
import { BarList } from "./BarList";

const RUNS = 20;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Measures ML-DSA-65 keygen/sign/verify on the visitor's own device. */
export function LiveTiming() {
  const [res, setRes] = useState<{ keygen: number; sign: number; verify: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const k: number[] = [], s: number[] = [], v: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const msg = crypto.getRandomValues(new Uint8Array(32));
      let t = performance.now();
      const kp = ml_dsa65.keygen(crypto.getRandomValues(new Uint8Array(32)));
      k.push(performance.now() - t);
      t = performance.now();
      const sig = ml_dsa65.sign(msg, kp.secretKey);
      s.push(performance.now() - t);
      t = performance.now();
      ml_dsa65.verify(sig, msg, kp.publicKey);
      v.push(performance.now() - t);
      if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));
    }
    setRes({ keygen: median(k), sign: median(s), verify: median(v) });
    setBusy(false);
  };
  return (
    <div>
      <button type="button" onClick={run} disabled={busy} className="mpill mpill--light disabled:opacity-60">
        {busy ? `Running ${RUNS} rounds…` : res ? "Run again" : `Measure on this device (${RUNS} rounds)`}
      </button>
      {res && (
        <div className="mt-5">
          <BarList
            title="ML-DSA-65 in this browser, median"
            unit="ms"
            bars={[
              { label: "Key generation", value: +res.keygen.toFixed(2), display: `${res.keygen.toFixed(1)} ms` },
              { label: "Sign", value: +res.sign.toFixed(2), display: `${res.sign.toFixed(1)} ms`, note: "varies: rejection sampling" },
              { label: "Verify", value: +res.verify.toFixed(2), display: `${res.verify.toFixed(1)} ms` },
            ]}
          />
        </div>
      )}
    </div>
  );
}
