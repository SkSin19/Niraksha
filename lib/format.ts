// Indian-format numbers: ₹ crore / lakh, MU, percentages.

export function inr(v: number, opts: { precise?: boolean } = {}): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(a >= 1e9 ? 0 : 2)} cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(opts.precise ? 2 : 1)} L`;
  if (a >= 1e3 && !opts.precise) return `${sign}₹${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(a).toLocaleString("en-IN")}`;
}

export function inrFull(v: number): string {
  return `₹${Math.round(v).toLocaleString("en-IN")}`;
}

export function pct(v: number, d = 1): string {
  return `${(v * 100).toFixed(d)}%`;
}

export function pp(v: number, d = 1): string {
  const s = (v * 100).toFixed(d);
  return `${v > 0 ? "+" : v < 0 ? "" : "±"}${s} pp`;
}

export function num(v: number, d = 0): string {
  return v.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
}

export function mu(mwh: number): string {
  return `${num(mwh / 1000, mwh >= 100000 ? 0 : 1)} MU`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
