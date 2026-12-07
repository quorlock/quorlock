"use client";
import { useEffect, useMemo, useState } from "react";
import { AGENT_PAYMENT_GAS, GAS, NETWORKS } from "@/lib/site";

const FALLBACK_GWEI = 0.02;
const RPC = process.env.NEXT_PUBLIC_GAS_RPC ?? NETWORKS.mainnet.rpc;

/** Gas table with costs from the live gas price (public RPC) and an editable ETH price. */
export function CostCalculator() {
  const [gwei, setGwei] = useState<number | null>(null);
  const [source, setSource] = useState<"live" | "fallback" | "loading">("loading");
  const [ethUsd, setEthUsd] = useState("1600");
  const [budget, setBudget] = useState("0.01");

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }),
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((j) => {
        const wei = Number(BigInt(j.result));
        if (!(wei > 0)) throw new Error("bad gas price");
        setGwei(wei / 1e9);
        setSource("live");
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setGwei(FALLBACK_GWEI);
        setSource("fallback");
      });
    return () => ctrl.abort();
  }, []);

  const price = Number(ethUsd) > 0 ? Number(ethUsd) : 0;
  const g = gwei ?? FALLBACK_GWEI;
  const eth = (gas: number) => (gas * g) / 1e9;
  const usd = (gas: number) => eth(gas) * price;

  const coverage = useMemo(() => {
    const b = Number(budget);
    if (!(b > 0)) return null;
    return { owner: Math.floor(b / eth(GAS[0].gas)), agent: Math.floor(b / eth(AGENT_PAYMENT_GAS)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budget, g]);

  const rows = [...GAS.map((r) => ({ action: r.action, note: r.note, gas: r.gas })), { action: "Agent payment within allowance", note: "agentPay, ETH or ERC-20", gas: AGENT_PAYMENT_GAS }];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="px-5 pt-4 text-left text-xs text-muted">
            Gas price{" "}
            <span className="font-mono text-ink">{gwei === null ? "…" : `${g.toPrecision(3)} gwei`}</span>{" "}
            {source === "live" ? "(live, Robinhood Chain mainnet RPC)" : source === "fallback" ? "(RPC unreachable: example value)" : ""}
          </caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-5 py-3 font-medium">Action</th>
              <th className="px-3 py-3 text-right font-medium">Gas</th>
              <th className="px-3 py-3 text-right font-medium">ETH</th>
              <th className="px-5 py-3 text-right font-medium">USD</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.action} className="border-t border-line">
                <td className="px-5 py-3">
                  {r.action}
                  <span className="block text-xs text-muted">{r.note}</span>
                </td>
                <td className="px-3 py-3 text-right font-mono">{r.gas.toLocaleString()}</td>
                <td className="px-3 py-3 text-right font-mono">{eth(r.gas).toPrecision(2)}</td>
                <td className="px-5 py-3 text-right font-mono">{price ? `$${usd(r.gas) < 0.01 ? usd(r.gas).toFixed(4) : usd(r.gas).toFixed(2)}` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card flex flex-col gap-4 p-5">
        <p className="font-semibold">How far does your gas account go?</p>
        <label className="text-sm text-muted">
          ETH in the gas account
          <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-ink" />
        </label>
        <label className="text-sm text-muted">
          ETH price (USD, edit to your own figure)
          <input value={ethUsd} onChange={(e) => setEthUsd(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-ink" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="owner actions" value={coverage ? coverage.owner.toLocaleString() : "-"} />
          <Stat label="agent payments" value={coverage ? coverage.agent.toLocaleString() : "-"} />
        </div>
        <p className="text-xs text-muted">
          Costs are gas × gas price. L1 data fees are not included and add to signature-heavy transactions when the parent chain is busy.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-black/20 p-3">
      <p className="font-mono text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
