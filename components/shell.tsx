"use client";

import { Check, Command, Menu, Moon, Pencil, RotateCcw, Search, ShieldCheck, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toggleTheme, useTheme } from "@/lib/theme";
import { api } from "@/lib/use-api";
import { CommandPalette, OPEN_PALETTE_EVENT } from "./command-palette";
import { MotionDirector, SpotlightTracker, useLive } from "./motion";
import { isActive, NAV } from "./nav";
import { ToastProvider } from "./toast";
import { cx } from "./ui";

// ------------------------------------------------------------------ officer identity

const OfficerCtx = createContext<{ officer: string; setOfficer: (s: string) => void }>({ officer: "", setOfficer: () => {} });
export const useOfficer = () => useContext(OfficerCtx);

// ------------------------------------------------------------------ training status (shared by boot overlay + header pill)

export interface TrainingStatus {
  phase: "boot" | "retrain" | "idle" | "error";
  pct: number;
  step: string;
  error?: string;
}

/** Ask the shell to watch training progress (call after starting a retrain). */
export const TRAINING_EVENT = "niriksha-training";
export const TRAINING_DONE_EVENT = "niriksha-training-done";

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-ember to-ember-2 shadow-lg shadow-ember/30">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M11 7.5 9.5 11h3L11 14.5" />
          <path d="m16 16 4 4" />
        </svg>
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-bold tracking-[0.18em] text-white">NIRIKSHA</p>
        <p className="text-[10.5px] text-white/55">AT&C loss copilot</p>
      </div>
    </div>
  );
}

function Sidebar({ open, onNavigate, status }: { open: boolean; onNavigate: () => void; status: TrainingStatus | null }) {
  const path = usePathname();
  const training = status && (status.phase === "boot" || status.phase === "retrain");
  return (
    <aside
      className={cx(
        "no-print fixed inset-y-0 left-0 z-30 flex w-[248px] flex-col overflow-hidden border-r border-white/5 bg-navy-deep px-3 py-5 text-white transition-transform lg:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full",
      )}
      aria-label="Main navigation"
    >
      {/* faint grid lines behind the nav */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden>
        <defs>
          <pattern id="sb-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" stroke="white" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#sb-grid)" />
      </svg>
      <div className="relative px-2">
        <Logo />
      </div>
      <nav className="relative mt-8 flex-1 space-y-0.5">
        {NAV.map((n) => {
          const active = isActive(n.href, path);
          const Icon = n.icon;
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] transition-colors",
                active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
              )}
            >
              {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gradient-to-b from-ember-2 to-ember" />}
              <Icon size={17} className={active ? "text-ember-2" : "text-white/50 group-hover:text-white/80"} />
              <span className="flex-1">{n.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="relative mx-1 mb-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11.5px] text-white/70">
        <span className={cx("live-dot h-2 w-2 shrink-0 rounded-full", training ? "text-amber-300 bg-amber-300" : status?.phase === "error" ? "bg-red-400 text-red-400" : "bg-emerald-400 text-emerald-400")} />
        <span className="truncate">
          {training ? `Training · ${Math.round((status?.pct ?? 0) * 100)}%` : status?.phase === "error" ? "Training failed" : "Models live · on-premise"}
        </span>
      </div>
      <div className="relative mx-1 rounded-xl border border-white/10 bg-white/5 p-3 text-[11.5px] leading-relaxed text-white/60">
        <div className="mb-1 flex items-center gap-1.5 font-medium text-white/85">
          <ShieldCheck size={14} className="text-emerald-300" /> Safeguards on
        </div>
        Masked IDs only · every number has a range and reasons · an officer approves every list · no automatic penalties.
      </div>
    </aside>
  );
}

function OfficerChip() {
  const { officer, setOfficer } = useOfficer();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(officer);
  useEffect(() => {
    const h = () => {
      setDraft(officer);
      setEdit(true);
    };
    window.addEventListener("niriksha-edit-officer", h);
    return () => window.removeEventListener("niriksha-edit-officer", h);
  }, [officer]);
  if (edit)
    return (
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) setOfficer(draft.trim());
          setEdit(false);
        }}
      >
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setEdit(false)}
          maxLength={60}
          className="h-9 w-44 rounded-lg border border-line bg-surface px-2 text-[13px] text-ink outline-none focus:ring-2 focus:ring-navy/20 sm:w-56"
          aria-label="Officer name"
        />
        <button className="rounded-lg bg-navy p-2 text-on-accent" aria-label="Save officer" disabled={!draft.trim()}>
          <Check size={14} />
        </button>
        <button type="button" onClick={() => setEdit(false)} className="rounded-lg p-2 text-muted hover:text-ink" aria-label="Cancel">
          <X size={14} />
        </button>
      </form>
    );
  return (
    <button
      onClick={() => {
        setDraft(officer);
        setEdit(true);
      }}
      className="group flex items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-1 pr-3 text-[13px] hover:border-navy/30"
      title="Signed-in officer (recorded on every decision)"
      aria-label={`Signed-in officer: ${officer}. Change`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy text-[11px] font-semibold text-on-accent">
        {officer
          .split(/\s+/)
          .map((w) => w[0])
          .join("")
          .slice(0, 2)
          .toUpperCase()}
      </span>
      <span className="hidden max-w-[200px] truncate text-ink sm:inline">{officer}</span>
      <Pencil size={12} className="text-muted group-hover:text-navy" />
    </button>
  );
}

function ThemeToggle() {
  const theme = useTheme();
  return (
    <button
      onClick={toggleTheme}
      className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface text-muted hover:text-ink"
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      title={theme === "dark" ? "Light theme" : "Dark control-room theme"}
    >
      <Sun size={16} className={cx("absolute transition-all duration-500", theme === "dark" ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0")} />
      <Moon size={16} className={cx("absolute transition-all duration-500", theme === "light" ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-0 opacity-0")} />
    </button>
  );
}

// ------------------------------------------------------------------ boot overlay with real training progress

function useTrainingStatus() {
  const [status, setStatus] = useState<TrainingStatus | null>(null);
  const [watch, setWatch] = useState(0);
  useEffect(() => {
    const h = () => setWatch((w) => w + 1);
    window.addEventListener(TRAINING_EVENT, h);
    return () => window.removeEventListener(TRAINING_EVENT, h);
  }, []);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let wasTraining = false;
    const poll = async () => {
      try {
        const s = await api<TrainingStatus>("/api/status");
        if (!alive) return;
        setStatus(s);
        const training = s.phase === "boot" || s.phase === "retrain";
        if (wasTraining && !training) window.dispatchEvent(new Event(TRAINING_DONE_EVENT));
        wasTraining = training;
        if (training) timer = setTimeout(poll, 600);
      } catch {
        if (alive) timer = setTimeout(poll, 2000);
      }
    };
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [watch]);
  return { status, retry: () => setWatch((w) => w + 1) };
}

function BootOverlay({ status, retry }: { status: TrainingStatus | null; retry: () => void }) {
  // only for the first start: wait 600 ms so a warm server never flashes the overlay
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 600);
    return () => clearTimeout(t);
  }, []);
  const show = slow && status && (status.phase === "boot" || status.phase === "error");
  if (!show) return null;
  const pct = Math.round(status.pct * 100);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-4 backdrop-blur-md lg:pl-[248px]" role="status" aria-live="polite">
      <div className="surface-card rise w-full max-w-md rounded-2xl border border-line bg-surface p-7">
        <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-ember">First start</p>
        <h2 className="mt-1 text-xl font-semibold text-ink">Training NIRIKSHA models</h2>
        <p className="mt-1 text-sm text-muted">Runs once per server start on one CPU, about 10–15 seconds. The app stays usable while it trains.</p>
        {status.phase === "error" ? (
          <div className="mt-5 rounded-xl bg-bad-soft p-3 text-sm text-bad">
            <p className="font-medium">Training failed</p>
            <p className="mt-0.5 text-ink-2">{status.error}</p>
            <button onClick={retry} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-navy">
              <RotateCcw size={13} /> Try again
            </button>
          </div>
        ) : (
          <>
            <div className="mt-6 flex items-baseline justify-between text-sm">
              <span className="text-ink">{status.step}</span>
              <span className="font-semibold tnum text-navy">{pct}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-gradient-to-r from-sky to-navy transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <ol className="mt-5 grid grid-cols-5 gap-1.5" aria-hidden>
              {[0.05, 0.2, 0.45, 0.65, 0.88].map((t) => (
                <li key={t} className={cx("h-1 rounded-full", status.pct >= t ? "bg-good" : "bg-surface-3")} />
              ))}
            </ol>
            <p className="mt-3 text-[12px] text-muted">Grouped 5-fold CV by feeder · robustness tests · repeated CV for the classifier · conformal ranges.</p>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ shell

const OFFICER_KEY = "niriksha.officer";
const DEFAULT_OFFICER = "EE Enforcement, Berhampur";
function subscribeOfficer(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("niriksha-officer", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("niriksha-officer", cb);
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const officer = useSyncExternalStore(
    subscribeOfficer,
    () => window.localStorage.getItem(OFFICER_KEY) || DEFAULT_OFFICER,
    () => DEFAULT_OFFICER,
  );
  const [menu, setMenu] = useState(false);
  const path = usePathname();
  const { status, retry } = useTrainingStatus();
  const mainRef = useRef<HTMLElement>(null);
  const setOfficer = (s: string) => {
    window.localStorage.setItem(OFFICER_KEY, s);
    window.dispatchEvent(new Event("niriksha-officer"));
  };
  const current = NAV.find((n) => isActive(n.href, path));
  const training = status?.phase === "retrain";
  return (
    <OfficerCtx.Provider value={{ officer, setOfficer }}>
      <ToastProvider>
        <a href="#app-main" className="sr-only z-[90] rounded-lg bg-surface px-3 py-2 text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        <Sidebar open={menu} onNavigate={() => setMenu(false)} status={status} />
        {menu && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setMenu(false)} />}
        <div className="min-h-screen lg:pl-[248px]">
          <header className="no-print sticky top-0 z-10 border-b border-line bg-canvas/75 backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
              <button className="rounded-lg p-2 text-ink lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu">
                <Menu size={20} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-ink">{current?.label ?? "NIRIKSHA"}</p>
                <p className="hidden truncate text-[12px] text-muted sm:block">Pilot DISCOM · southern Odisha · 8 divisions · masked data</p>
              </div>
              {training && (
                <span className="hidden items-center gap-2 rounded-full border border-amber/30 bg-warn-soft px-3 py-1 text-[12px] font-medium text-warn md:inline-flex" role="status">
                  <span className="live-dot h-1.5 w-1.5 rounded-full bg-warn text-warn" />
                  Retraining · {Math.round(status.pct * 100)}%
                </span>
              )}
              <button
                onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
                className="hidden h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] text-muted hover:border-navy/30 hover:text-ink md:flex"
                aria-label="Search or jump to (Ctrl K)"
              >
                <Search size={14} />
                <span className="w-36 text-left lg:w-48">Search or jump to…</span>
                <kbd className="flex items-center gap-0.5 rounded-md border border-line px-1.5 text-[10.5px]">
                  <Command size={10} />K
                </kbd>
              </button>
              <button
                onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-muted md:hidden"
                aria-label="Search"
              >
                <Search size={16} />
              </button>
              <ThemeToggle />
              <OfficerChip />
            </div>
          </header>
          <main id="app-main" ref={mainRef} tabIndex={-1} className="mx-auto max-w-[1400px] px-4 py-6 outline-none sm:px-6">
            {children}
          </main>
        </div>
        <BootOverlay status={status} retry={retry} />
        <CommandPalette />
        <MotionDirector />
        <SpotlightTracker />
      </ToastProvider>
    </OfficerCtx.Provider>
  );
}

export function PageIntro({ eyebrow, title, children, action }: { eyebrow: string; title: string; children?: ReactNode; action?: ReactNode }) {
  const ref = useLive<HTMLDivElement>();
  return (
    <div ref={ref} className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between" data-reveal>
      <div className="max-w-3xl">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-ember">
          <span className="h-px w-6 bg-gradient-to-r from-transparent to-ember" />
          {eyebrow}
        </p>
        <h1 className="mt-1.5 text-[28px] font-semibold tracking-tight text-ink">{title}</h1>
        {children && <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{children}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
