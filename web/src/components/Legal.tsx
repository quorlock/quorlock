import type { ReactNode } from "react";
import { Container } from "./ui";

export function Legal({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <Container className="max-w-3xl py-14">
      <article className="prose-docs">
        <p className="meyebrow">Legal</p>
        <h1 className="mh mh--m">{title}</h1>
        <p className="mt-4 text-sm text-muted">Last updated {updated}</p>
        <div className="my-6 rounded-2xl border border-line-strong p-4 text-sm text-muted">
          Template text. Have it reviewed by a lawyer in your jurisdiction before you rely on it.
        </div>
        {children}
      </article>
    </Container>
  );
}
