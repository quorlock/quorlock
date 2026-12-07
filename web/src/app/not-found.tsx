import type { Metadata } from "next";
import { Button, Container } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Container className="flex min-h-[70vh] flex-col justify-center py-24">
      <p className="meyebrow">Error 404</p>
      <h1 className="mh mh--xl">This page<br />is not here.</h1>
      <p className="mt-6 max-w-xl text-lg text-muted">The link may be old, or the address has a typo. Everything else still works.</p>
      <div className="mt-10 flex flex-wrap gap-3">
        <Button href="/">Back to home</Button>
        <Button href="/docs/" variant="ghost">Read the guide</Button>
      </div>
    </Container>
  );
}
