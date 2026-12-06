// Deterministic pseudo-random helpers so the synthetic dataset is identical on every start.

export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  /** mulberry32 */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.uniform(a, b + 1));
  }
  normal(mu = 0, sd = 1): number {
    const u = Math.max(1e-12, this.next());
    const v = this.next();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  lognormal(mu: number, sd: number): number {
    return Math.exp(this.normal(mu, sd));
  }
  bernoulli(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  weighted<T extends string>(w: Record<T, number>): T {
    const keys = Object.keys(w) as T[];
    const total = keys.reduce((s, k) => s + w[k], 0);
    let r = this.next() * total;
    for (const k of keys) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return keys[keys.length - 1];
  }
  shuffle<T>(arr: T[]): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
