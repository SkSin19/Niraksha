"use client";

import gsap from "gsap";
import { ArrowRight, CornerDownLeft, Download, Moon, Route, Search, Sun, UserRound, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ComponentType, useEffect, useMemo, useRef, useState } from "react";
import { DIVISIONS, DIVISION_BY_CODE, FEEDER_TYPE_LABEL } from "@/lib/domain";
import { inr, pct } from "@/lib/format";
import { toggleTheme, useTheme } from "@/lib/theme";
import type { FeederSummary } from "@/lib/types";
import { loadFeeders } from "@/lib/feeders-cache";
import { NAV } from "./nav";
import { cx } from "./ui";

type Item = {
  id: string;
  group: "Go to" | "Actions" | "Feeders" | "Plan raids";
  label: string;
  hint?: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  keywords?: string;
  run: () => void;
};

export const OPEN_PALETTE_EVENT = "niriksha-palette";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [feeders, setFeeders] = useState<FeederSummary[] | null>(null);
  const router = useRouter();
  const theme = useTheme();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  const show = () => {
    restore.current = document.activeElement as HTMLElement | null;
    setQ("");
    setSel(0);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    restore.current?.focus?.();
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => {
          if (!o) {
            restore.current = document.activeElement as HTMLElement | null;
            setQ("");
            setSel(0);
          }
          return !o;
        });
      }
    };
    const ext = () => show();
    window.addEventListener("keydown", key);
    window.addEventListener(OPEN_PALETTE_EVENT, ext);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener(OPEN_PALETTE_EVENT, ext);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    if (panel.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      gsap.fromTo(panel.current, { y: -12, scale: 0.98, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.3, ease: "power3.out" });
    if (!feeders) loadFeeders().then(setFeeders).catch(() => {});
  }, [open, feeders]);

  const go = (href: string) => () => router.push(href);
  const items: Item[] = useMemo(() => {
    const base: Item[] = [
      ...NAV.map((n) => ({ id: `nav-${n.href}`, group: "Go to" as const, label: n.label, hint: n.hint, icon: n.icon, run: go(n.href) })),
      { id: "theme", group: "Actions", label: theme === "dark" ? "Switch to light theme" : "Switch to dark control-room theme", icon: theme === "dark" ? Sun : Moon, keywords: "theme dark light mode", run: toggleTheme },
      { id: "plan", group: "Actions", label: "Generate a raid plan", hint: "Raid planner", icon: Route, keywords: "raid plan pack inspection squad", run: go("/raid-planner") },
      { id: "below", group: "Actions", label: "Show feeders billing below the model's range", icon: Zap, keywords: "anomaly below gap theft", run: go("/feeders?view=anomaly") },
      { id: "csv", group: "Actions", label: "Download this quarter's energy audit (CSV)", icon: Download, keywords: "bee export csv audit", run: () => window.open("/api/energy-audit/csv", "_blank") },
      { id: "officer", group: "Actions", label: "Change signed-in officer", icon: UserRound, keywords: "officer name user", run: () => window.dispatchEvent(new Event("niriksha-edit-officer")) },
      ...DIVISIONS.map((d) => ({ id: `div-${d.code}`, group: "Plan raids" as const, label: `Plan raids in ${d.name}`, icon: Route, keywords: `${d.code} division`, run: go(`/raid-planner?division=${d.code}`) })),
    ];
    const fs: Item[] = (feeders ?? [])
      .slice()
      .sort((a, b) => b.lossRs - a.lossRs)
      .map((f) => ({
        id: `f-${f.code}`,
        group: "Feeders" as const,
        label: f.code,
        hint: `${DIVISION_BY_CODE[f.division].name} · ${FEEDER_TYPE_LABEL[f.type]} · AT&C ${pct(f.atc, 0)} · ${inr(f.lossRs)}/yr`,
        icon: Zap,
        keywords: `${DIVISION_BY_CODE[f.division].name} ${f.type}`,
        run: go(`/feeders?f=${f.code}`),
      }));
    return [...base, ...fs];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feeders, theme]);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return items.filter((i) => i.group !== "Feeders" && i.group !== "Plan raids").concat(items.filter((i) => i.group === "Feeders").slice(0, 5));
    const words = t.split(/\s+/);
    return items
      .map((i) => {
        const hay = `${i.label} ${i.hint ?? ""} ${i.keywords ?? ""}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return null;
        const score = (i.label.toLowerCase().startsWith(t) ? 0 : 1) + (i.group === "Feeders" ? 0.5 : 0);
        return { i, score };
      })
      .filter((x): x is { i: Item; score: number } => !!x)
      .sort((a, b) => a.score - b.score)
      .slice(0, 40)
      .map((x) => x.i);
  }, [items, q]);

  const active = Math.min(sel, Math.max(0, results.length - 1));
  useEffect(() => {
    document.getElementById(`cmd-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;
  const run = (i: Item) => {
    setOpen(false);
    i.run();
  };
  return (
    <div className="no-print fixed inset-0 z-[80] flex items-start justify-center p-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-navy-deep/50 backdrop-blur-sm" onClick={close} />
      <div ref={panel} className="surface-card relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={17} className="text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(results.length - 1, s + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter" && results[active]) run(results[active]);
            }}
            placeholder="Search pages, feeders, divisions, actions…"
            className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
          />
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <ul id="cmd-list" role="listbox" className="scroll-thin max-h-[56vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{q}”.</li>}
          {results.map((r, idx) => {
            const header = r.group !== results[idx - 1]?.group ? r.group : null;
            const Icon = r.icon;
            return (
              <li key={r.id} role="presentation">
                {header && <p className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{header}</p>}
                <button
                  id={`cmd-${idx}`}
                  role="option"
                  aria-selected={idx === active}
                  onMouseMove={() => setSel(idx)}
                  onClick={() => run(r)}
                  className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", idx === active ? "bg-navy/10" : "")}
                >
                  <Icon size={16} className={idx === active ? "text-navy" : "text-muted"} />
                  <span className={cx("text-[13.5px]", r.group === "Feeders" ? "font-mono" : "", "text-ink")}>{r.label}</span>
                  {r.hint && <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{r.hint}</span>}
                  {idx === active ? <CornerDownLeft size={14} className="ml-auto shrink-0 text-muted" /> : <ArrowRight size={14} className="ml-auto shrink-0 text-transparent" />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11.5px] text-muted">
          <span>
            <kbd className="rounded border border-line px-1">↑</kbd> <kbd className="rounded border border-line px-1">↓</kbd> move
          </span>
          <span>
            <kbd className="rounded border border-line px-1">Enter</kbd> open
          </span>
          <span className="ml-auto">
            <kbd className="rounded border border-line px-1">Ctrl</kbd> <kbd className="rounded border border-line px-1">K</kbd> anywhere
          </span>
        </div>
      </div>
    </div>
  );
}
