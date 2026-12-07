import type { Metadata } from "next";
import { Container, fmtGas } from "@/components/ui";
import { BarList } from "@/components/bench/BarList";
import { LiveTiming } from "@/components/bench/LiveTiming";
import { AGENT_PAYMENT_GAS, GAS, PROFILE, SIZES } from "@/lib/site";

export const metadata: Metadata = { title: "Benchmark", description: "Measured gas for on-chain ML-DSA-65 verification and vault actions." };

export default function Benchmark() {
  const bars = [...GAS.map((g) => ({ label: g.action, value: g.gas, note: g.note })), { label: "Agent payment", value: AGENT_PAYMENT_GAS, note: "agentPay" }]
    .sort((a, b) => b.value - a.value)
    .map((b) => ({ ...b, display: fmtGas(b.value) }));
  return (
    <Container className="py-14">
      <p className="meyebrow">Benchmark</p>
      <h1 className="mh mh--m">Gas, measured</h1>
      <p className="mt-6 max-w-2xl text-lg text-muted">
        Whole-transaction gas from the Foundry test suite and the end-to-end tests on a local chain, with real {SIZES.signature.toLocaleString()}-byte ML-DSA-65 signatures.
        No precompile: every step of verification runs as EVM code.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-6">
        <BarList title="Gas per transaction" unit="gas" bars={bars} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="card p-6">
            <h2 className="font-semibold">Why registration pays off</h2>
            <p className="mt-2 text-sm text-muted">
              Verifying from the raw public key means expanding the matrix Â with SHAKE128 on every call: about 174 Keccak permutations. Registering stores the
              expanded key once (27,712 bytes in two data contracts), cutting each owner action from ≈21.6M to ≈4.1M gas. Break-even after two actions.
            </p>
          </div>
          <div className="card overflow-x-auto p-6">
            <h2 className="font-semibold">Where the gas goes</h2>
            <table className="mt-3 w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Step</th><th className="py-2 text-right font-medium">Gas each</th><th className="py-2 text-right font-medium">Per verify<span className="block font-normal">registered / raw key</span></th></tr>
              </thead>
              <tbody>
                {PROFILE.map((p) => (
                  <tr key={p.part} className="border-t border-line">
                    <td className="py-2">{p.part}</td>
                    <td className="py-2 text-right font-mono">{p.gas.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono text-muted">{p.perVerify}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <section className="card p-6">
          <h2 className="font-semibold">Signing time on your device</h2>
          <p className="mb-4 mt-2 text-sm text-muted">Signing happens in the browser, so its speed depends on your hardware. Run it here; nothing leaves the page.</p>
          <LiveTiming />
        </section>

        <p className="text-sm text-muted">
          Method: <code className="font-mono">forge test --gas-report</code> and the signer e2e suite against anvil (solc 0.8.28, optimizer 200 runs, Shanghai). Numbers on a
          live network match within a few percent; L1 data fees come on top.
        </p>
      </div>
    </Container>
  );
}
