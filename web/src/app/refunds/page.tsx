import type { Metadata } from "next";
import { Legal } from "@/components/Legal";

export const metadata: Metadata = { title: "Refunds" };

export default function Refunds() {
  return (
    <Legal title="Refund policy" updated="7 December 2026">
      <h2>Free plan</h2>
      <p>The wallet, contracts and SDK are free, so there is nothing to refund.</p>
      <h2>Gas fees</h2>
      <p>Network fees go to the blockchain, not to us. They cannot be refunded, including for transactions that revert.</p>
      <h2>Paid plans (not yet available)</h2>
      <p>When paid plans launch, you will be able to cancel at any time. Monthly plans will stop at the end of the current period. Yearly plans will be refundable pro rata within 14 days of purchase.</p>
    </Legal>
  );
}
