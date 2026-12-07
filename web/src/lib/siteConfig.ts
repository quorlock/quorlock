"use client";
// Runtime settings the owner edits in /admin: the $QUOR contract address and the X link.
// The server writes them to /site-config.json; until that loads (or if it is missing, as in local
// builds) the defaults from site.ts are used, so every page renders without it.
import { useSyncExternalStore } from "react";
import { LINKS, TICKER } from "./site";

export type SiteConfig = { ticker: string; ca: string; x: string };

const DEFAULTS: SiteConfig = { ticker: TICKER, ca: "", x: LINKS.x };
const EVM = /^0x[0-9a-fA-F]{40}$/;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const X_URL = /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/;

/** Keeps only values that look right, so a damaged file can never inject a bad link. */
export function sanitize(j: unknown): Partial<SiteConfig> {
  if (!j || typeof j !== "object") return {};
  const o = j as Record<string, unknown>;
  const out: Partial<SiteConfig> = {};
  if (typeof o.ca === "string" && (o.ca === "" || EVM.test(o.ca) || BASE58.test(o.ca))) out.ca = o.ca;
  if (typeof o.x === "string" && X_URL.test(o.x)) out.x = o.x;
  return out;
}

let current = DEFAULTS;
let started = false;
const subs = new Set<() => void>();

function load() {
  if (started || typeof window === "undefined") return;
  started = true;
  fetch("/site-config.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const next = { ...current, ...sanitize(j) };
      if (next.ca !== current.ca || next.x !== current.x) {
        current = next;
        subs.forEach((f) => f());
      }
    })
    .catch(() => {});
}

/** Lets the admin panel show a saved change at once, without a reload. */
export function setSiteConfig(c: Partial<SiteConfig>) {
  current = { ...current, ...sanitize(c) };
  subs.forEach((f) => f());
}

export function useSiteConfig(): SiteConfig {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      load();
      return () => subs.delete(cb);
    },
    () => current,
    () => DEFAULTS,
  );
}

export const shortAddress = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
