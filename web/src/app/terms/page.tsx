import type { Metadata } from "next";
import { Legal } from "@/components/Legal";
import { BRAND } from "@/lib/site";

export const metadata: Metadata = { title: "Terms" };

export default function Terms() {
  return (
    <Legal title="Terms of use" updated="7 December 2026">
      <h2>1. What {BRAND} is</h2>
      <p>{BRAND} is open-source software under the MIT licence: smart contracts, a browser wallet, a command-line tool and an SDK. The code is public at <a href="https://github.com/quorlock/quorlock">github.com/quorlock/quorlock</a>. We do not hold your keys or your funds, and we cannot move, freeze or recover them.</p>
      <h2>2. No audit</h2>
      <p>The software has not been independently audited. It may contain bugs that lead to loss of funds. Use testnet, or only amounts you can afford to lose. The mainnet tools limit each vault to 0.05 ETH for this reason.</p>
      <h2>3. Your responsibilities</h2>
      <ul>
        <li>Keep your password and backup file safe. Without them nobody can restore access.</li>
        <li>Check every action before you sign it.</li>
        <li>Follow the laws that apply to you.</li>
      </ul>
      <h2>4. No warranty</h2>
      <p>The software is provided &quot;as is&quot;, without warranty of any kind. To the extent the law allows, the authors are not liable for any loss arising from its use.</p>
      <h2>5. Paid plans</h2>
      <p>Paid plans are not available yet. When they are, their terms will be shown before you pay.</p>
      <h2>6. Changes</h2>
      <p>We may update these terms. The date at the top shows the latest version.</p>
    </Legal>
  );
}
