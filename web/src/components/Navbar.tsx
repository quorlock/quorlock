"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND, LINKS } from "@/lib/site";
import { Roll } from "./ui";
import { useSiteConfig } from "@/lib/siteConfig";

/** Big numbered links in the full-screen menu. */
const MAIN = [
  { href: "/#how", label: "How it works" },
  { href: "/#access", label: "Access levels" },
  { href: "/#use-cases", label: "Use cases" },
  { href: "/#costs", label: "Costs" },
  { href: "/#pricing", label: "Pricing" },
  { href: LINKS.try, label: "Try it" },
  { href: "/#faq", label: "FAQ" },
  { href: LINKS.tokenomics, label: "Tokenomics" },
];

/** Every other destination of the old dropdowns, grouped as before. */
const SIDE = [
  {
    label: "Product",
    items: [
      { href: "/#product", label: "What you get" },
      { href: "/#limits", label: "Limits" },
      { href: "/#agent", label: "Terminal agent" },
      { href: "/#download", label: "Download" },
    ],
  },
  {
    label: "Developers",
    items: [
      { href: LINKS.docs, label: "Guide" },
      { href: LINKS.benchmark, label: "Benchmark" },
      { href: "/docs/#deploy", label: "Deploy from source" },
      { href: LINKS.wallet, label: "Wallet in the browser" },
    ],
  },
];

export function Navbar() {
  const pathname = usePathname();
  const home = pathname === "/";
  const [open, setOpen] = useState(false);
  const cfg = useSiteConfig();
  const [light, setLight] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // colour flips over light sections; a soft backdrop appears on content pages once scrolled
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      const y = 32;
      setLight([...document.querySelectorAll('[data-theme="light"]')].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= y && r.bottom > y;
      }));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, [pathname]);

  // the menu covers the page: stop scrolling behind it, close on Escape or navigation
  useEffect(() => {
    if (!open) return;
    window.__lenis?.stop();
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => {
      window.__lenis?.start();
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">
        Skip to content
      </a>
      <header id="mnav" className={`mnav ${light && !open ? "is-light" : ""} ${scrolled ? "is-scrolled" : ""} ${home ? "is-home" : ""}`}>
        <Link href="/" className="mnav__brand" aria-label={`${BRAND} home`} onClick={close}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mark-mono.svg" alt="" />
          <span>{BRAND}</span>
        </Link>
        <div className="mnav__right">
          <a className="mpill mpill--ghost mnav__wide" href={cfg.x} target="_blank" rel="noopener noreferrer" aria-label="X (Twitter)">
            𝕏
          </a>
          <Link className="mpill mpill--ghost mnav__wide" href="/#download" onClick={close}>
            <Roll t="Download" />
          </Link>
          <button type="button" className="mpill mpill--ghost" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
            <Roll t={open ? "Close" : "Menu"} />
          </button>
          <a className="mpill mpill--light" href={LINKS.wallet}>
            <Roll t="Open wallet" />
          </a>
        </div>
      </header>

      {open && (
        <div className="menu" id="menu" role="dialog" aria-modal="true" aria-label="Menu">
          <nav className="menu__links" aria-label="Main">
            {MAIN.map((l, i) => (
              <a key={l.label} href={l.href} onClick={close} style={{ ["--i" as string]: i }}>
                <small>{String(i + 1).padStart(2, "0")}</small>
                {l.label}
              </a>
            ))}
          </nav>
          <div className="menu__side">
            {SIDE.map((g) => (
              <div key={g.label}>
                <small>{g.label}</small>
                {g.items.map((i) => (
                  <a key={i.label} href={i.href} onClick={close}>
                    {i.label}
                  </a>
                ))}
              </div>
            ))}
            <div>
              <small>Follow</small>
              <a href={cfg.x} target="_blank" rel="noopener noreferrer">
                X ↗
              </a>
              <a href={LINKS.github} target="_blank" rel="noopener noreferrer">
                GitHub ↗
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
