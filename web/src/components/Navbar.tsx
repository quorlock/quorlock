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
      { href: LINKS.download, label: "Download" },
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
          <a className="mpill mpill--ghost mnav__wide" href={LINKS.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
            <svg style={{ display: "block" }} width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
          </a>
          <Link className="mpill mpill--ghost mnav__wide" href={LINKS.download} onClick={close}>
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
