import type { Metadata } from "next";
import { Legal } from "@/components/Legal";
import { BRAND } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <Legal title="Privacy policy" updated="7 December 2026">
      <h2>What we collect</h2>
      <p>Nothing. This site has no accounts, no cookies, no analytics and no tracking pixels. Fonts and scripts are served from this site.</p>
      <h2>The wallet</h2>
      <p>Your keys are created and stored in your own browser, encrypted with your password. They are never sent to us. The wallet talks only to the RPC endpoint you choose, which can see your IP address and the transactions you send.</p>
      <h2>Requests this site makes</h2>
      <ul>
        <li>The cost calculator asks the public Robinhood Chain RPC for the current gas price.</li>
        <li>The playground and the benchmark run entirely in your browser.</li>
      </ul>
      <h2>Public blockchain data</h2>
      <p>Transactions are public and permanent. Anyone can see your vault address, its balance and its history. {BRAND} cannot remove them.</p>
      <h2>Hosting</h2>
      <p>The company hosting this static site may keep standard server logs (IP address, time, page). Check their policy.</p>
    </Legal>
  );
}
