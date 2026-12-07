import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { Playground } from "@/components/try/Playground";

export const metadata: Metadata = { title: "Playground", description: "Generate an ML-DSA-65 key, sign and verify, entirely in your browser." };

export default function TryPage() {
  return (
    <Container className="py-14">
      <p className="meyebrow">Playground</p>
      <h1 className="mh mh--m">Sign something post-quantum</h1>
      <p className="mt-6 max-w-2xl text-lg text-muted">
        Everything below runs in this tab with <code className="font-mono text-ink">@noble/post-quantum</code>. Nothing is sent anywhere, and these keys are throwaway: do not
        use them for funds.
      </p>
      <div className="mt-10">
        <Playground />
      </div>
    </Container>
  );
}
