"use client";

// One motion layer for the whole app, built on GSAP.
// Pages only tag elements; the director animates them as they appear:
//   data-reveal            fade + rise (staggered in batches, on scroll)
//   data-draw  (svg path)  line draws itself in
//   data-grow="x" | "y"    bar grows from its base
// Everything respects prefers-reduced-motion and runs once per element.
// Elements are only touched once their own React tree has hydrated (it sets data-live
// from an effect), so streamed Suspense content never sees a DOM it did not render.

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollTrigger);

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** true when the user has not asked for reduced motion */
export function useMotionOK() {
  return useSyncExternalStore(
    subscribeMotion,
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

function animateDraw(el: SVGPathElement) {
  if (el.getAttribute("stroke-dasharray")) return; // dashed series keep their dashes
  const len = el.getTotalLength?.() ?? 0;
  if (!len) return;
  gsap.fromTo(
    el,
    { strokeDasharray: len, strokeDashoffset: len },
    { strokeDashoffset: 0, duration: 1.3, ease: "power2.out", onComplete: () => gsap.set(el, { clearProps: "strokeDasharray,strokeDashoffset" }) },
  );
}

function animateGrow(els: Element[]) {
  const xs = els.filter((e) => e.getAttribute("data-grow") === "x");
  const ys = els.filter((e) => e.getAttribute("data-grow") !== "x");
  if (xs.length) gsap.from(xs, { scaleX: 0, transformOrigin: "0% 50%", duration: 0.9, ease: "power3.out", stagger: 0.03 });
  if (ys.length) gsap.from(ys, { scaleY: 0, transformOrigin: "50% 100%", transformBox: "fill-box", duration: 0.9, ease: "power3.out", stagger: 0.04 });
}

/** Mounted once in the shell: watches <main> and animates tagged elements as they appear. */
export function MotionDirector({ rootId = "app-main" }: { rootId?: string }) {
  const path = usePathname();
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      document.documentElement.classList.remove("js-motion");
      return;
    }
    // GSAP is running: cancel the no-JS safety timer set by the boot script
    clearTimeout((window as unknown as { __revealFallback?: number }).__revealFallback);
    let raf = 0;
    const triggers: ScrollTrigger[] = [];
    const run = () => {
      raf = 0;
      const live = (el: Element) => el.closest("[data-live]") !== null;
      const fresh = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])")).filter((el) => live(el) && (el.offsetParent !== null || el.getClientRects().length));
      fresh.forEach((el) => el.setAttribute("data-revealed", ""));
      // inside drawers and dialogs (their own scroll container) reveal at once
      const inDialog = fresh.filter((el) => el.closest("[role=dialog]"));
      const onPage = fresh.filter((el) => !el.closest("[role=dialog]"));
      if (inDialog.length)
        gsap.fromTo(inDialog, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out", stagger: 0.05, clearProps: "transform" });
      if (onPage.length) {
        const made = ScrollTrigger.batch(onPage, {
          start: "top 92%",
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(batch, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out", stagger: 0.06, overwrite: true, clearProps: "transform" }),
        });
        triggers.push(...made);
      }
      const draws = Array.from(root.querySelectorAll<SVGPathElement>("path[data-draw]:not([data-drawn])")).filter(live);
      draws.forEach((el) => {
        el.setAttribute("data-drawn", "");
        animateDraw(el);
      });
      const grows = Array.from(root.querySelectorAll("[data-grow]:not([data-grown])")).filter(live);
      grows.forEach((el) => el.setAttribute("data-grown", ""));
      if (grows.length) animateGrow(grows);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-live"] });
    // route changes: refresh trigger positions once layout settles
    const t = setTimeout(() => ScrollTrigger.refresh(), 400);
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(t);
      triggers.forEach((x) => x.kill());
    };
  }, [path, rootId]);

  // gentle page-enter on navigation
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(root, { opacity: 0.4, y: 6 }, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out", clearProps: "transform,opacity" });
  }, [path, rootId]);
  return null;
}

/** Ref that marks an element as hydrated (data-live) so the motion director may animate it. */
export function useLive<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.setAttribute("data-live", "");
  }, []);
  return ref;
}

/** Number that counts to its value (and re-counts from the old value when it changes). */
export function CountUp({ value, format, duration = 1.1, className }: { value: number; format: (v: number) => string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const fmt = useRef(format);
  useEffect(() => {
    fmt.current = format;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = prev.current ?? 0;
    prev.current = value;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !Number.isFinite(value)) {
      el.textContent = fmt.current(value);
      return;
    }
    const o = { v: from };
    const tw = gsap.to(o, {
      v: value,
      duration,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = fmt.current(o.v);
      },
    });
    return () => {
      tw.kill();
    };
  }, [value, duration]);
  // the server/first render shows the final value, so the text is right even without JS
  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}

/** Wrapper that leans gently toward the pointer (for primary calls to action). */
export function Magnetic({ children, strength = 0.25, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    const xTo = gsap.quickTo(el, "x", { duration: 0.5, ease: "power3.out" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * strength);
      yTo((e.clientY - (r.top + r.height / 2)) * strength);
    };
    const leave = () => {
      xTo(0);
      yTo(0);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [strength]);
  return (
    <span ref={ref} className={className ?? "inline-flex"}>
      {children}
    </span>
  );
}

/** Pointer-tracking spotlight for every .surface-card (one listener for the page). */
export function SpotlightTracker() {
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!last) return;
      const card = (last.target as Element | null)?.closest?.<HTMLElement>(".surface-card");
      if (!card || !card.closest("[data-live]")) return; // never touch markup that has not hydrated
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${last.clientX - r.left}px`);
      card.style.setProperty("--my", `${last.clientY - r.top}px`);
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}

/** "Stamp" burst for approvals: scales an element in with a little overshoot. */
export function useStamp<T extends HTMLElement>(trigger: unknown) {
  const ref = useRef<T>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(el, { scale: 1.6, opacity: 0, rotate: -12 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.55, ease: "back.out(2.2)" });
  }, [trigger]);
  return ref;
}

/** true once the element has been on screen (used to mount heavy 3D scenes lazily). Pass `ref` as a callback ref. */
export function useInView<T extends Element>(rootMargin = "200px") {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setVisible(e.isIntersecting);
        if (e.isIntersecting) setSeen(true);
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, rootMargin]);
  return { ref: setEl, seen, visible };
}
