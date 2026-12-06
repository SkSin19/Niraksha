"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import gsap from "gsap";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

type Tone = "success" | "error" | "info";
interface Toast {
  id: number;
  tone: Tone;
  title: string;
  body?: string;
  action?: { label: string; onClick: () => void };
}

const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

/** toast({ tone, title, body?, action? }) */
export const useToast = () => useContext(Ctx);

const ICON = { success: CheckCircle2, error: AlertTriangle, info: Info };
const TONE = { success: "text-good", error: "text-bad", info: "text-sky" };

function ToastCard({ t, remove }: { t: Toast; remove: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onClose = useCallback(() => remove(t.id), [remove, t.id]);
  const Icon = ICON[t.tone];
  useEffect(() => {
    const el = ref.current;
    if (el && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      gsap.fromTo(el, { x: 40, opacity: 0, scale: 0.96 }, { x: 0, opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.6)" });
    const timer = setTimeout(onClose, t.tone === "error" ? 7000 : 4500);
    return () => clearTimeout(timer);
  }, [onClose, t.tone]);
  return (
    <div
      ref={ref}
      role={t.tone === "error" ? "alert" : "status"}
      className="surface-card pointer-events-auto flex w-[340px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-2xl border border-line bg-surface/95 p-3.5 backdrop-blur"
    >
      <Icon size={18} className={`mt-0.5 shrink-0 ${TONE[t.tone]}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-ink">{t.title}</p>
        {t.body && <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{t.body}</p>}
        {t.action && (
          <button
            onClick={() => {
              t.action!.onClick();
              onClose();
            }}
            className="mt-1.5 text-[12.5px] font-medium text-navy hover:underline"
          >
            {t.action.label} →
          </button>
        )}
      </div>
      <button onClick={onClose} aria-label="Dismiss" className="rounded-md p-0.5 text-muted hover:text-ink">
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((t: Omit<Toast, "id">) => {
    seq.current += 1;
    const id = seq.current;
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
  }, []);
  const remove = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-4 right-4 z-[70] flex flex-col items-end gap-2" aria-live="polite">
        {items.map((t) => (
          <ToastCard key={t.id} t={t} remove={remove} />
        ))}
      </div>
    </Ctx.Provider>
  );
}
