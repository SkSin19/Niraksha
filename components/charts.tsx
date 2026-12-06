"use client";

import { type ReactNode, useId, useMemo, useState } from "react";
import { cx } from "./ui";

// ------------------------------------------------------------------ line chart

export interface Series {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  width?: number;
}

export function LineChart({
  data,
  xKey,
  series,
  band,
  target,
  height = 260,
  yFormat = (v) => v.toFixed(2),
  xFormat = (v) => String(v),
  markers = [],
  yDomain,
  area,
  label,
}: {
  data: Record<string, number | string | boolean>[];
  xKey: string;
  series: Series[];
  band?: { lo: string; hi: string; color: string; label: string };
  target?: { lo: number; hi: number; label: string };
  height?: number;
  yFormat?: (v: number) => string;
  xFormat?: (v: string | number) => string;
  markers?: { index: number; label: string }[];
  yDomain?: [number, number];
  area?: string;
  /** accessible description; defaults to the series names */
  label?: string;
}) {
  const W = 760;
  const H = height;
  const m = { t: 14, r: 16, b: 28, l: 52 };
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");

  const { y0, y1 } = useMemo(() => {
    if (yDomain) return { y0: yDomain[0], y1: yDomain[1] };
    const vals: number[] = [];
    for (const d of data) {
      for (const s of series) vals.push(Number(d[s.key]));
      if (band) vals.push(Number(d[band.lo]), Number(d[band.hi]));
    }
    if (target) vals.push(target.lo, target.hi);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    const pad = (hi - lo) * 0.12 || 0.05;
    lo -= pad;
    hi += pad;
    return { y0: lo, y1: hi };
  }, [data, series, band, target, yDomain]);

  const n = data.length;
  const x = (i: number) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - m.l - m.r));
  const y = (v: number) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);
  const ticks = 5;
  const yt = Array.from({ length: ticks }, (_, i) => y0 + ((y1 - y0) * i) / (ticks - 1));
  const path = (k: string) => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(Number(d[k])).toFixed(1)}`).join("");
  const xEvery = Math.max(1, Math.ceil(n / 8));

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sky/50"
        role="img"
        aria-label={`${label ?? series.map((s) => s.label).join(" vs ")}. Use left and right arrow keys to read values.`}
        tabIndex={0}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover((h) => h ?? n - 1)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
          else if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
          else return;
          e.preventDefault();
        }}
      >
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={series[0]?.color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={series[0]?.color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {yt.map((v, i) => (
          <g key={i}>
            <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="var(--color-surface-3)" />
            <text x={m.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)" className="tnum">
              {yFormat(v)}
            </text>
          </g>
        ))}
        {target && (
          <g>
            <rect x={m.l} width={W - m.l - m.r} y={y(target.hi)} height={Math.max(1, y(target.lo) - y(target.hi))} fill="var(--color-good)" opacity="0.08" />
            <text x={W - m.r - 6} y={y(target.hi) - 5} textAnchor="end" fontSize="11" fill="var(--color-good)" fontWeight="500">
              {target.label}
            </text>
          </g>
        )}
        {band && (
          <path
            d={
              data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(Number(d[band.hi]))}`).join("") +
              data
                .map((_, j) => {
                  const i = n - 1 - j;
                  return `L${x(i)},${y(Number(data[i][band.lo]))}`;
                })
                .join("") +
              "Z"
            }
            fill={band.color}
            opacity="0.16"
          />
        )}
        {area && <path d={`${path(area)}L${x(n - 1)},${H - m.b}L${x(0)},${H - m.b}Z`} fill={`url(#g${gid})`} />}
        {markers.map((mk) => (
          <g key={mk.index}>
            <line x1={x(mk.index)} x2={x(mk.index)} y1={m.t} y2={H - m.b} stroke="var(--color-ember)" strokeDasharray="3 3" opacity="0.6" />
            <text x={x(mk.index) + 4} y={m.t + 10} fontSize="10.5" fill="var(--color-ember)">
              {mk.label}
            </text>
          </g>
        ))}
        {series.map((s) => (
          <path key={s.key} data-draw="" d={path(s.key)} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.2} strokeDasharray={s.dashed ? "5 4" : undefined} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {data.map((d, i) =>
          i % xEvery === 0 || i === n - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
              {xFormat(d[xKey] as string)}
            </text>
          ) : null,
        )}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={H - m.b} stroke="var(--color-subtle)" strokeDasharray="2 3" />
            {series.map((s) => (
              <circle key={s.key} cx={x(hover)} cy={y(Number(data[hover][s.key]))} r="4" fill="var(--color-surface)" stroke={s.color} strokeWidth="2" />
            ))}
          </g>
        )}
        {data.map((_, i) => (
          <rect
            key={i}
            x={x(i) - (W - m.l - m.r) / Math.max(1, n - 1) / 2}
            width={(W - m.l - m.r) / Math.max(1, n - 1)}
            y={m.t}
            height={H - m.t - m.b}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>
      {hover !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-xl border border-line bg-surface/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W * 0.6 ? "-105%" : "8%"})` }}
        >
          <p className="mb-1 font-semibold text-ink">{xFormat(data[hover][xKey] as string)}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </span>
              <span className="font-medium text-ink tnum">{yFormat(Number(data[hover][s.key]))}</span>
            </p>
          ))}
          {band && (
            <p className="mt-0.5 flex justify-between gap-3 text-muted">
              <span>{band.label}</span>
              <span className="tnum">
                {yFormat(Number(data[hover][band.lo]))}–{yFormat(Number(data[hover][band.hi]))}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean; band?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          {i.band ? (
            <span className="h-2.5 w-4 rounded-sm" style={{ background: i.color, opacity: 0.25 }} />
          ) : (
            <span className="h-0.5 w-4" style={{ background: i.dashed ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)` : i.color }} />
          )}
          {i.label}
        </span>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ sparkline

export function Sparkline({ values, color = "var(--color-navy)", width = 96, height = 28, fill = true }: { values: number[]; color?: string; width?: number; height?: number; fill?: boolean }) {
  if (!values.length) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const r = hi - lo || 1;
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * width, height - 2 - ((v - lo) / r) * (height - 4)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" aria-hidden>
      {fill && <path d={`${d}L${width},${height}L0,${height}Z`} fill={color} opacity="0.08" />}
      <path data-draw="" d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill={color} />
    </svg>
  );
}

// ------------------------------------------------------------------ bars

export function BarList({
  items,
  format,
  max,
}: {
  items: { label: ReactNode; value: number; color?: string; sub?: ReactNode; compare?: number; compareLabel?: string }[];
  format: (v: number) => string;
  max?: number;
}) {
  const mx = max ?? Math.max(...items.map((i) => Math.max(i.value, i.compare ?? 0)), 1e-9);
  return (
    <div className="space-y-3">
      {items.map((it, k) => (
        <div key={k}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
            <span className="truncate text-ink">{it.label}</span>
            <span className="shrink-0 font-medium text-ink tnum">
              {format(it.value)}
              {it.sub && <span className="ml-1.5 font-normal text-muted">{it.sub}</span>}
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-surface-3">
            {it.compare !== undefined && <div className="absolute inset-y-0 left-0 rounded-full bg-faint" style={{ width: `${(it.compare / mx) * 100}%` }} title={it.compareLabel} />}
            <div data-grow="x" className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(it.value / mx) * 100}%`, background: it.color ?? "var(--color-navy)", opacity: it.compare !== undefined ? 0.9 : 1, height: it.compare !== undefined ? "100%" : undefined }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StackBar({ segments, height = 10, className }: { segments: { value: number; color: string; label: string }[]; height?: number; className?: string }) {
  const tot = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <div
      className={cx("flex w-full overflow-hidden rounded-full bg-surface-3", className)}
      style={{ height }}
      role="img"
      aria-label={segments.map((s) => `${s.label} ${(s.value * 100).toFixed(1)}%`).join(", ")}
    >
      {segments.map((s) => (
        <div key={s.label} title={`${s.label}: ${(s.value * 100).toFixed(1)}%`} style={{ width: `${(s.value / tot) * 100}%`, background: s.color }} />
      ))}
    </div>
  );
}

/** Grouped vertical bars, e.g. model vs baseline per category. */
export function GroupedBars({
  groups,
  series,
  height = 220,
  format = (v) => v.toFixed(2),
  label,
}: {
  groups: { label: string; values: number[] }[];
  series: { label: string; color: string }[];
  height?: number;
  format?: (v: number) => string;
  label?: string;
}) {
  const W = 640;
  const H = height;
  const m = { t: 18, r: 8, b: 30, l: 8 };
  const mx = Math.max(...groups.flatMap((g) => g.values), 1e-9) * 1.12;
  const gw = (W - m.l - m.r) / groups.length;
  const bw = Math.min(28, (gw * 0.7) / series.length);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={label ?? groups.map((g) => `${g.label}: ${g.values.map((v, i) => `${series[i]?.label} ${format(v)}`).join(", ")}`).join("; ")}
    >
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke="var(--color-line)" />
      {groups.map((g, gi) => {
        const cx0 = m.l + gw * gi + gw / 2 - (bw * series.length) / 2;
        return (
          <g key={g.label}>
            {g.values.map((v, si) => {
              const h = (v / mx) * (H - m.t - m.b);
              return (
                <g key={si}>
                  <rect data-grow="y" x={cx0 + si * bw + 1} y={H - m.b - h} width={bw - 2} height={h} rx="4" fill={series[si].color} />
                  <text x={cx0 + si * bw + bw / 2} y={H - m.b - h - 4} textAnchor="middle" fontSize="10" fill="var(--color-ink-2)" className="tnum">
                    {format(v)}
                  </text>
                </g>
              );
            })}
            <text x={m.l + gw * gi + gw / 2} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
              {g.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ waterfall

export function Waterfall({ steps, format, height = 240 }: { steps: { label: string; value: number; kind: "total" | "loss"; color?: string }[]; format: (v: number) => string; height?: number }) {
  const W = 720;
  const H = height;
  const m = { t: 22, r: 10, b: 40, l: 10 };
  const max = Math.max(...steps.filter((s) => s.kind === "total").map((s) => s.value));
  const bw = (W - m.l - m.r) / steps.length;
  const y = (v: number) => m.t + (1 - v / max) * (H - m.t - m.b);
  // running level after each step, computed up front (no mutation during render)
  const levels = steps.reduce<number[]>((acc, s, i) => {
    const prev = i ? acc[i - 1] : 0;
    acc.push(s.kind === "total" ? s.value : prev - s.value);
    return acc;
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Energy waterfall: ${steps.map((s) => `${s.label} ${s.kind === "loss" ? "minus " : ""}${format(s.value)}`).join(", ")}`}>
      {steps.map((s, i) => {
        const before = i ? levels[i - 1] : 0;
        const top = s.kind === "total" ? y(s.value) : y(before);
        const bottom = s.kind === "total" ? y(0) : y(levels[i]);
        const color = s.color ?? (s.kind === "total" ? "var(--color-navy)" : "var(--color-ember)");
        const x0 = m.l + i * bw + bw * 0.16;
        return (
          <g key={s.label}>
            <rect data-grow="y" x={x0} y={top} width={bw * 0.68} height={Math.max(2, bottom - top)} rx="5" fill={color} opacity={s.kind === "total" ? 1 : 0.9} />
            {i < steps.length - 1 && <line x1={x0 + bw * 0.68} x2={x0 + bw} y1={s.kind === "total" ? top : bottom} y2={s.kind === "total" ? top : bottom} stroke="var(--color-subtle)" strokeDasharray="2 3" />}
            <text x={x0 + bw * 0.34} y={top - 6} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="var(--color-ink)" className="tnum">
              {s.kind === "loss" ? "−" : ""}
              {format(s.value)}
            </text>
            <text x={x0 + bw * 0.34} y={H - 22} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
              {s.label}
            </text>
            {s.kind === "loss" && (
              <text x={x0 + bw * 0.34} y={H - 8} textAnchor="middle" fontSize="10.5" fill={color} className="tnum">
                {((s.value / max) * 100).toFixed(1)}%
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ 15-minute load curve

export function LoadCurve({ profile, peer, height = 200 }: { profile: number[]; peer: number[]; height?: number }) {
  const W = 720;
  const H = height;
  const m = { t: 12, r: 10, b: 26, l: 44 };
  const hi = Math.max(...profile, ...peer) * 1.1;
  const x = (q: number) => m.l + (q / 95) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - v / hi) * (H - m.t - m.b);
  const d = (p: number[]) => p.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="15-minute load curve of this feeder against similar feeders over a day">
      <rect x={x(0)} width={x(20) - x(0)} y={m.t} height={H - m.t - m.b} fill="var(--color-navy)" opacity="0.05" />
      <rect x={x(88)} width={x(95) - x(88)} y={m.t} height={H - m.t - m.b} fill="var(--color-navy)" opacity="0.05" />
      <rect x={x(72)} width={x(88) - x(72)} y={m.t} height={H - m.t - m.b} fill="var(--color-ember)" opacity="0.05" />
      <text x={x(10)} y={m.t + 12} textAnchor="middle" fontSize="10.5" fill="var(--color-navy)" opacity="0.7">
        night 00–05
      </text>
      <text x={x(80)} y={m.t + 12} textAnchor="middle" fontSize="10.5" fill="var(--color-ember)" opacity="0.8">
        evening 18–22
      </text>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={m.l} x2={W - m.r} y1={y(hi * f)} y2={y(hi * f)} stroke="var(--color-surface-3)" />
          <text x={m.l - 6} y={y(hi * f) + 4} textAnchor="end" fontSize="10.5" fill="var(--color-muted)" className="tnum">
            {(hi * f).toFixed(1)}
          </text>
        </g>
      ))}
      <path d={`${d(profile)}L${x(95)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--color-sky)" opacity="0.12" />
      <path d={d(peer)} fill="none" stroke="var(--color-subtle)" strokeWidth="1.6" strokeDasharray="5 4" />
      <path data-draw="" d={d(profile)} fill="none" stroke="var(--color-sky)" strokeWidth="2.2" />
      {[0, 4, 8, 12, 16, 20, 24].map((h) => (
        <text key={h} x={x(Math.min(95, h * 4))} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
          {String(h).padStart(2, "0")}:00
        </text>
      ))}
      <text x={12} y={m.t + 4} fontSize="10.5" fill="var(--color-muted)" transform={`rotate(-90 12 ${m.t + 4})`} textAnchor="end">
        MW
      </text>
    </svg>
  );
}

// ------------------------------------------------------------------ confusion matrix

export function ConfusionMatrix({ matrix, labels }: { matrix: number[][]; labels: string[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-[11.5px] tnum">
        <thead>
          <tr>
            <th className="p-1 text-left text-[10.5px] font-normal leading-tight text-muted">actual ↓<br />pred →</th>
            {labels.map((l) => (
              <th key={l} className="p-0.5 text-[10.5px] font-medium text-muted">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => {
            const tot = row.reduce((a, b) => a + b, 0) || 1;
            return (
              <tr key={i}>
                <th className="p-1 pr-2 text-left font-medium text-muted">{labels[i]}</th>
                {row.map((v, j) => {
                  const f = v / tot;
                  return (
                    <td key={j} className="p-0.5">
                      <div
                        className="flex h-8 w-11 items-center justify-center rounded-md"
                        style={{
                          background: i === j ? `color-mix(in srgb, var(--color-navy) ${Math.round((0.1 + f * 0.85) * 100)}%, transparent)` : `color-mix(in srgb, var(--color-ember) ${Math.round(f * 90)}%, transparent)`,
                          color: f > 0.45 ? (i === j ? "var(--color-on-accent)" : "white") : "var(--color-ink)",
                        }}
                        title={`${(f * 100).toFixed(0)}% of actual ${labels[i]}`}
                      >
                        {v}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ donut

export function Donut({ segments, size = 140, label, sub }: { segments: { value: number; color: string; label: string }[]; size?: number; label?: ReactNode; sub?: ReactNode }) {
  const tot = segments.reduce((s, x) => s + x.value, 0) || 1;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const offsets = segments.reduce<number[]>((acc, s, i) => {
    acc.push(i ? acc[i - 1] + (segments[i - 1].value / tot) * c : 0);
    return acc;
  }, []);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={segments.map((s) => `${s.label} ${((s.value / tot) * 100).toFixed(0)}%`).join(", ")}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-3)" strokeWidth="14" />
        {segments.map((s, i) => {
          const len = (s.value / tot) * c;
          return <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth="14" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offsets[i]} />;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-semibold text-ink tnum">{label}</span>
        {sub && <span className="text-[11px] text-muted">{sub}</span>}
      </div>
    </div>
  );
}
