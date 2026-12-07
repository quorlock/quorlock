"use client";
// Homepage motion: Lenis smooth scroll, GSAP scroll choreography, line reveals and the Three.js scenes.
// Everything here only adds motion to markup that is already complete and readable without JavaScript.
import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import type { Scene } from "./scenes";

declare global {
  interface Window { __lenis?: Lenis | null }
}

const EASE = "expo.out";
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function HomeMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger, SplitText);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.documentElement;
    if (reduce) root.classList.add("no-motion");
    const cleanups: (() => void)[] = [];
    const scenes: { hero?: Scene; globe?: Scene; tube?: Scene } = {};
    let alive = true;

    /* ---------- smooth scroll ---------- */
    let lenis: Lenis | null = null;
    if (!reduce) {
      lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
      window.__lenis = lenis;
      lenis.on("scroll", ScrollTrigger.update);
      const raf = (t: number) => lenis?.raf(t * 1000);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
      lenis.stop();
      cleanups.push(() => { gsap.ticker.remove(raf); lenis?.destroy(); window.__lenis = null; });
    }
    const scrollTo = (hash: string) => {
      const el = document.getElementById(hash.slice(1));
      if (!el) return false;
      if (lenis) lenis.scrollTo(el, { offset: 0, duration: 1.6 });
      else el.scrollIntoView();
      history.replaceState(null, "", hash);
      return true;
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") || "";
      const hash = href.startsWith("#") ? href : href.startsWith("/#") ? href.slice(1) : "";
      if (hash.length < 2) return;
      if (scrollTo(hash)) e.preventDefault();
    };
    document.addEventListener("click", onClick);
    cleanups.push(() => document.removeEventListener("click", onClick));

    const ctx = gsap.context(() => {
      /* ---------- 3D scenes (Three.js loads only here) ---------- */
      const gl = hasWebGL();
      if (!gl) document.body.classList.add("no-webgl");
      const heroReady = gl
        ? import("./scenes").then((m) => {
            if (!alive) return;
            const tryMake = (f: () => Scene) => { try { return f(); } catch (err) { console.warn(err); return undefined; } };
            scenes.hero = tryMake(() => m.heroScene($<HTMLCanvasElement>("#heroCanvas")!));
            // the globe and the tunnel are built only when their section comes near, so the first screen stays fast
            const whenNear = (sel: string, build: () => void) => {
              const el = $(sel);
              if (!el) return;
              const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); if (alive) build(); } }, { rootMargin: "100% 0px" });
              io.observe(el);
              cleanups.push(() => io.disconnect());
            };
            whenNear("#infra", () => { scenes.globe = tryMake(() => m.globeScene($<HTMLCanvasElement>("#globeCanvas")!)); });
            whenNear("#tube", () => {
              m.tubeScene($<HTMLCanvasElement>("#tubeCanvas")!).then((s) => { if (alive) scenes.tube = s; else s.dispose(); }).catch((err) => console.warn(err));
            });
            if (!scenes.hero) document.body.classList.add("no-webgl");
          }).catch((err) => { console.warn(err); document.body.classList.add("no-webgl"); })
        : Promise.resolve();

      /* ---------- loader ---------- */
      const loader = $("#loader");
      let loaderDone = false;
      const finishLoader = () => { loaderDone = true; loader?.remove(); root.classList.remove("is-loading"); lenis?.start(); };
      // a scene that arrives after the loader has gone still gets its intro
      heroReady.then(() => { if (loaderDone && scenes.hero && !scenes.hero.state.intro) gsap.to(scenes.hero.state, { intro: 1, duration: 2.6, ease: EASE }); });
      const introText = () => {
        const h1 = $(".hero3d h1");
        if (h1) {
          const s = SplitText.create(h1, { type: "lines", mask: "lines", linesClass: "split-line" });
          gsap.from(s.lines, { yPercent: 110, duration: 1.4, ease: EASE, stagger: 0.09 });
        }
        gsap.from(".hero3d [data-fade]", { opacity: 0, y: 16, duration: 1.2, ease: EASE, stagger: 0.1, delay: 0.3 });
        gsap.from("#mnav > *", { opacity: 0, y: -10, duration: 1, ease: EASE, stagger: 0.08 });
      };
      if (reduce || !loader) {
        finishLoader();
        heroReady.then(() => { if (scenes.hero) scenes.hero.state.intro = 1; });
      } else {
        root.classList.add("is-loading");
        const num = $("#loaderNum"), bar = $("#loaderBar");
        const obj = { v: 0 };
        const paint = () => { if (num) num.textContent = String(Math.round(obj.v)); if (bar) bar.style.transform = `scaleX(${obj.v / 100})`; };
        gsap.to(obj, { v: 86, duration: 1.4, ease: "power2.out", onUpdate: paint });
        // wait for fonts and the 3D hero, but never keep a slow device behind the loader for long
        const ready = Promise.race([Promise.all([document.fonts?.ready, heroReady, new Promise((r) => setTimeout(r, 900))]), new Promise((r) => setTimeout(r, 2500))]);
        ready.then(() => {
          gsap.to(obj, {
            v: 100, duration: 0.5, delay: 0.4, ease: "power2.inOut", onUpdate: paint,
            onComplete: () => {
              const tl = gsap.timeline();
              tl.to(loader, { yPercent: -100, duration: 1.2, ease: "expo.inOut" }).add(finishLoader, ">-0.1");
              if (scenes.hero) tl.to(scenes.hero.state, { intro: 1, duration: 2.6, ease: EASE }, 0.3);
              tl.add(introText, 0.7);
            },
          });
        });
      }

      /* ---------- reveals ---------- */
      if (!reduce) {
        document.fonts?.ready.then(() => {
          if (!alive) return;
          ctx.add(() => {
            $$("[data-split]").forEach((el) => {
              if (el.closest(".hero3d")) return;
              const s = SplitText.create(el, { type: "lines", mask: "lines", linesClass: "split-line" });
              gsap.from(s.lines, { yPercent: 110, duration: 1.3, ease: EASE, stagger: 0.08, scrollTrigger: { trigger: el, start: "top 88%" } });
            });
            ScrollTrigger.refresh();
          });
        });
        $$("[data-fade]").forEach((el) => {
          if (el.closest(".hero3d")) return;
          gsap.from(el, { opacity: 0, y: 28, duration: 1.2, ease: EASE, scrollTrigger: { trigger: el, start: "top 90%" } });
        });
      }

      /* ---------- hero ---------- */
      ScrollTrigger.create({ trigger: "#hero", start: "top top", end: "bottom bottom", scrub: true, onUpdate: (st) => { if (scenes.hero) scenes.hero.state.progress = st.progress; } });
      if (!reduce) gsap.to(".hero3d__copy, .hero3d__scroll", { opacity: 0, y: -40, ease: "none", scrollTrigger: { trigger: "#hero", start: "top top", end: "40% top", scrub: true } });

      /* ---------- globe + toasts ---------- */
      if (!reduce) {
        gsap.fromTo(".infra__globe", { yPercent: 25 }, { yPercent: -12, ease: "none", scrollTrigger: { trigger: "#infra", start: "top bottom", end: "bottom top", scrub: true } });
        const toasts = $$("[data-toast]");
        gsap.set(toasts, { opacity: 0, y: 14, scale: 0.96 });
        const tl = gsap.timeline({ scrollTrigger: { trigger: "#infra", start: "top 30%", end: "bottom 60%", scrub: true } });
        toasts.forEach((t, i) => {
          tl.to(t, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "power2.out" }, i * 0.55).to(t, { opacity: 0, y: -14, duration: 0.4, ease: "power2.in" }, i * 0.55 + 1.3);
        });
      }
      ScrollTrigger.create({ trigger: "#infra", start: "top bottom", end: "bottom top", onUpdate: (st) => { if (scenes.globe) scenes.globe.state.progress = st.progress; } });

      /* ---------- tunnel ---------- */
      ScrollTrigger.create({ trigger: "#tube", start: "top top", end: "bottom bottom", scrub: true, onUpdate: (st) => { if (scenes.tube) scenes.tube.state.progress = st.progress; } });
      if (!reduce) gsap.fromTo(".tube__copy", { opacity: 0, y: 40 }, { opacity: 1, y: 0, ease: "none", scrollTrigger: { trigger: "#tube", start: "55% top", end: "75% top", scrub: true } });

      /* ---------- flowing numbers (light section) ---------- */
      {
        const items = $$("#numbers .numbers__col span").map((el) => ({ el, side: el.parentElement!.classList.contains("numbers__col--l") ? 0 : 1, phase: Number(el.dataset.phase) }));
        let prog = 0, vis = false, raf = 0;
        ScrollTrigger.create({ trigger: "#numbers", start: "top bottom", end: "bottom top", onUpdate: (st) => (prog = st.progress), onToggle: (st) => (vis = st.isActive) });
        const frame = (now: number) => {
          if (vis) {
            const H = innerHeight, W = innerWidth / 2, dim = innerWidth < 760 ? 0.16 : 0.85;
            const t = reduce ? 0 : now / 1000;
            for (const it of items) {
              const v = (((it.phase + prog * 1.4 + t * 0.012) % 1) + 1) % 1;
              const arc = Math.sin(v * Math.PI);
              const y = v * H * 1.15 - H * 0.075;
              const x = it.side === 0 ? W * (0.78 - 0.42 * arc) : W * (0.22 + 0.42 * arc);
              it.el.style.transform = `translate(${x - W / 2}px, ${y}px) translate(-50%, -50%) scale(${0.65 + arc * 0.75})`;
              it.el.style.opacity = (Math.pow(arc, 1.6) * dim).toFixed(3);
            }
          }
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        cleanups.push(() => cancelAnimationFrame(raf));
      }

      /* ---------- cinematic access levels ---------- */
      if (!reduce) gsap.fromTo(".cine__bg", { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: "#access", start: "top bottom", end: "bottom top", scrub: true } });

      /* ---------- words ---------- */
      {
        const stack = $$(".words__stack span"), big = $$(".words__big span");
        let cur = -1;
        const set = (i: number) => {
          if (i === cur) return;
          cur = i;
          stack.forEach((s, k) => s.classList.toggle("is-on", k === i));
          big.forEach((s, k) => s.classList.toggle("is-on", k === i));
        };
        set(0);
        ScrollTrigger.create({ trigger: "#words", start: "top top", end: "bottom bottom", onUpdate: (st) => set(Math.min(big.length - 1, Math.floor(st.progress * big.length))) });
        if (!reduce) gsap.fromTo(".words__mark", { scale: 0.85, rotate: -8, opacity: 0.06 }, { scale: 1.25, rotate: 8, opacity: 0.16, ease: "none", scrollTrigger: { trigger: "#words", start: "top top", end: "bottom bottom", scrub: true } });
      }

      /* ---------- made list ---------- */
      const made = $$(".made__list li");
      made.forEach((li) => {
        ScrollTrigger.create({ trigger: li, start: "top 60%", end: "bottom 60%", onToggle: (st) => { if (st.isActive) { made.forEach((x) => x.classList.remove("is-on")); li.classList.add("is-on"); } } });
      });

      /* ---------- pricing lamp ---------- */
      if (!reduce) {
        gsap.fromTo(".lamp__bg", { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: { trigger: ".lamp", start: "top bottom", end: "bottom top", scrub: true } });
        gsap.fromTo(".lamp__glow", { opacity: 0.3, scale: 0.8 }, { opacity: 1, scale: 1.1, ease: "none", scrollTrigger: { trigger: ".lamp", start: "top 80%", end: "center center", scrub: true } });
      }
    });

    /* ---------- FAQ accordion ---------- */
    const count = $("#faqCount");
    if (count) count.textContent = String($$(".acc details").length).padStart(2, "0");
    const accHandlers = $$<HTMLDetailsElement>(".acc details").map((d) => {
      const p = d.querySelector("p")!;
      const summary = d.querySelector("summary")!;
      const h = (e: Event) => {
        if (reduce) return;
        e.preventDefault();
        if (d.open) gsap.to(p, { height: 0, opacity: 0, duration: 0.5, ease: "power3.inOut", onComplete: () => { d.open = false; gsap.set(p, { clearProps: "all" }); ScrollTrigger.refresh(); } });
        else { d.open = true; gsap.from(p, { height: 0, opacity: 0, duration: 0.7, ease: EASE, onComplete: () => { ScrollTrigger.refresh(); } }); }
      };
      summary.addEventListener("click", h);
      return () => summary.removeEventListener("click", h);
    });
    cleanups.push(...accHandlers);

    const onLoad = () => ScrollTrigger.refresh();
    addEventListener("load", onLoad);
    cleanups.push(() => removeEventListener("load", onLoad));
    // a deep link like /#pricing: jump there once the page is laid out
    if (location.hash.length > 1) setTimeout(() => { const el = document.getElementById(location.hash.slice(1)); if (!el) return; if (lenis) lenis.scrollTo(el, { immediate: true }); else el.scrollIntoView(); }, 50);

    return () => {
      alive = false;
      ctx.revert();
      cleanups.forEach((f) => f());
      Object.values(scenes).forEach((s) => s?.dispose());
      root.classList.remove("is-loading", "no-motion");
      document.body.classList.remove("no-webgl");
    };
  }, []);
  return null;
}
