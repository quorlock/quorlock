import Link from "next/link";
import type { ReactNode } from "react";
import { Reveal } from "./Reveal";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  className = "",
}: {
  id?: string;
  eyebrow?: string;
  title: ReactNode;
  intro?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`py-20 sm:py-28 ${className}`}>
      <Container>
        <Reveal>
          <div className="max-w-2xl">
            {eyebrow && <p className="meyebrow">{eyebrow}</p>}
            <h2 className="mh mh--m">{title}</h2>
            {intro && <p className="mp mt-5">{intro}</p>}
          </div>
        </Reveal>
        {children && <div className="mt-12">{children}</div>}
      </Container>
    </section>
  );
}

export function Button({
  href,
  children,
  variant = "primary",
  className = "",
  external,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
  className?: string;
  external?: boolean;
}) {
  const cls = `mpill ${variant === "primary" ? "mpill--light" : "mpill--line"} ${className}`;
  const label = typeof children === "string" ? <Roll t={children} /> : children;
  if (external || href.startsWith("http") || href.endsWith(".html")) {
    return (
      <a href={href} className={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {label}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {label}
    </Link>
  );
}

export function Tag({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "accent" | "warn" }) {
  const t =
    tone === "accent"
      ? "border-line-strong text-ink"
      : tone === "warn"
        ? "border-warn/40 text-warn"
        : "border-line-strong text-muted";
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${t}`}>{children}</span>;
}

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono ${className}`}>{children}</span>;
}

export const fmtGas = (g: number) =>
  g >= 1_000_000 ? `${(g / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : `${Math.round(g / 1000)}k`;

/** Text that rolls up on hover (the label is duplicated for the effect; screen readers hear it once). */
export function Roll({ t }: { t: string }) {
  return (
    <span className="roll">
      <span>{t}</span>
      <span aria-hidden="true">{t}</span>
    </span>
  );
}
