"use client";

import { X } from "lucide-react";
import { useLive } from "./motion";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, pad = true, reveal = true, ...rest }: { children: ReactNode; className?: string; pad?: boolean; reveal?: boolean; "aria-label"?: string }) {
  const ref = useLive<HTMLElement>();
  return (
    <section
      ref={ref}
      {...rest}
      data-reveal={reveal ? "" : undefined}
      className={cx(
        "surface-card rounded-2xl border border-line",
        // a background passed by the caller replaces the default surface
        !/(^|\s)bg-(?!gradient)/.test(className ?? "") && "bg-surface",
        pad && "p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action, icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex items-start gap-2.5">
        {icon && <div className="mt-0.5 text-navy">{icon}</div>}
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

type Tone = "neutral" | "navy" | "ember" | "sky" | "good" | "warn" | "bad";
const TONE: Record<Tone, string> = {
  neutral: "bg-surface-3 text-ink-2",
  navy: "bg-navy/10 text-navy",
  ember: "bg-ember-soft text-ember",
  sky: "bg-sky-soft text-sky-ink",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
};

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium", TONE[tone], className)}>
      {children}
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  size = "md",
  disabled,
  type = "button",
  className,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "ember";
  size?: "sm" | "md";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  title?: string;
}) {
  const v = {
    primary: "bg-navy text-on-accent hover:bg-navy-2 shadow-sm",
    ember: "bg-ember text-white hover:brightness-110 shadow-sm",
    secondary: "bg-surface text-ink border border-line hover:bg-surface-2 hover:border-faint",
    ghost: "text-navy hover:bg-navy/5",
    danger: "bg-surface text-bad border border-bad/30 hover:bg-bad-soft",
  }[variant];
  const s = size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm";
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-[background-color,border-color,color,transform,filter] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky disabled:cursor-not-allowed disabled:opacity-50",
        v,
        s,
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-xl bg-surface-3 p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all",
            value === o.value ? "bg-surface text-navy shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        {hint && <span className="text-[12px] text-muted tnum">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

export const inputCls =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition placeholder:text-muted focus:border-navy/40 focus:ring-4 focus:ring-navy/10";

export function Select({ value, onChange, children, className, ...rest }: { value: string; onChange: (v: string) => void; children: ReactNode; className?: string; "aria-label"?: string }) {
  return (
    <select {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, "pr-8", className)}>
      {children}
    </select>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "good" | "bad" | "warn";
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-medium uppercase tracking-wide text-muted">{label}</p>
        {icon && <div className="text-navy/70">{icon}</div>}
      </div>
      <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight text-ink tnum">{value}</p>
      {sub && (
        <p className={cx("mt-2 text-[12.5px]", tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-muted")}>
          {sub}
        </p>
      )}
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-xl", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[118px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Skeleton className="h-80 xl:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <Card className="border-bad/20 bg-bad-soft/40">
      <p className="text-sm font-medium text-bad">Something went wrong</p>
      <p className="mt-1 text-sm text-ink/80">{error}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Card>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 rounded-2xl bg-navy/5 p-3 text-navy">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// open dialogs, innermost last: only the top one reacts to Escape / Tab
const dialogStack: object[] = [];

/** Keeps Tab inside the dialog, closes on Escape, and gives focus back when it closes. */
function useDialog(open: boolean, onClose: () => void, ref: RefObject<HTMLDivElement | null>) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []).filter(
        (x) => x.offsetParent !== null,
      );
    // focus the first field if there is one, else the dialog itself
    const first = el?.querySelector<HTMLElement>("input,textarea,select") ?? el;
    first?.focus({ preventScroll: true });
    const token = {};
    dialogStack.push(token);
    const key = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token) return;
      if (e.key === "Escape") {
        close.current();
      } else if (e.key === "Tab" && el) {
        const f = focusables();
        if (!f.length) return;
        const a = f[0];
        const z = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      dialogStack.splice(dialogStack.indexOf(token), 1);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [open, ref]);
}

export function Drawer({ open, onClose, children, width = "max-w-4xl", label }: { open: boolean; onClose: () => void; children: ReactNode; width?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(open, onClose, ref);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-navy-deep/40 backdrop-blur-[3px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={cx("slide-in relative h-full w-full overflow-y-auto border-l border-line bg-canvas shadow-2xl outline-none scroll-thin", width)}>
        <button onClick={onClose} aria-label="Close" className="no-print absolute right-4 top-4 z-10 rounded-full border border-line bg-surface p-2 text-muted shadow hover:text-ink">
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, children, title, width = "max-w-lg" }: { open: boolean; onClose: () => void; children: ReactNode; title?: ReactNode; width?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(open, onClose, ref);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Dialog"}>
      <div className="no-print absolute inset-0 bg-navy-deep/50 backdrop-blur-[3px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={cx("rise relative max-h-[92vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface shadow-2xl outline-none scroll-thin", width)}>
        {title && (
          <div className="no-print flex items-center justify-between border-b border-line px-5 py-4">
            <h3 className="font-semibold text-ink">{title}</h3>
            <button onClick={onClose} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-surface-3 hover:text-ink">
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function ProgressBar({ value, color = "var(--color-navy)", className, track = "var(--color-surface-3)" }: { value: number; color?: string; className?: string; track?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full", className)} style={{ background: track }}>
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  );
}

export function Delta({ value, goodWhen = "down", format }: { value: number; goodWhen?: "down" | "up"; format: (v: number) => string }) {
  const good = goodWhen === "down" ? value < 0 : value > 0;
  return <span className={cx("font-medium", Math.abs(value) < 1e-4 ? "text-muted" : good ? "text-good" : "text-bad")}>{format(value)}</span>;
}
