"use client";

import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const KEY = "niriksha.theme";

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    () => "dark",
  );
}

export function setTheme(t: Theme) {
  const d = document.documentElement;
  d.classList.add("theme-switching");
  d.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {}
  window.setTimeout(() => d.classList.remove("theme-switching"), 400);
}

export function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
}

/** Resolved token colours (hex/rgb strings) for canvas and WebGL code, re-read on theme change. */
export function readTokens<K extends string>(names: readonly K[]): Record<K, string> {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--color-${n}`).trim() || "#888888"])) as Record<K, string>;
}
