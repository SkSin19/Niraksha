// A compact gradient-boosted decision tree library (histogram splits, L2 leaves,
// row/column subsampling) with Saabas path contributions for explanations.
// Plays the role LightGBM/CatBoost play in the concept note; same idea, zero deps,
// small enough to train on one CPU in a couple of seconds.

import { Rng } from "../rng";

export interface GbmParams {
  rounds: number;
  learningRate: number;
  maxDepth: number;
  minLeaf: number;
  lambda: number;
  rowSample: number;
  colSample: number;
  bins: number;
  seed: number;
}

export const DEFAULT_PARAMS: GbmParams = {
  rounds: 120,
  learningRate: 0.08,
  maxDepth: 4,
  minLeaf: 12,
  lambda: 2,
  rowSample: 0.8,
  colSample: 0.85,
  bins: 32,
  seed: 7,
};

/** Flat tree: node i is a leaf when feature[i] === -1. */
export interface Tree {
  feature: number[];
  threshold: number[];
  left: number[];
  right: number[];
  value: number[]; // already multiplied by learning rate
}

interface Binned {
  /** per feature: bin index per row */
  codes: Uint8Array[];
  /** per feature: upper edge of each bin (value <= edge[b] falls in bin b) */
  edges: number[][];
}

function buildBins(X: number[][], nBins: number): Binned {
  const n = X.length;
  const p = X[0].length;
  const codes: Uint8Array[] = [];
  const edges: number[][] = [];
  for (let j = 0; j < p; j++) {
    const vals = new Float64Array(n);
    for (let i = 0; i < n; i++) vals[i] = X[i][j];
    const sorted = Array.from(vals).sort((a, b) => a - b);
    const uniq: number[] = [];
    for (const v of sorted) if (uniq.length === 0 || uniq[uniq.length - 1] !== v) uniq.push(v);
    let e: number[];
    if (uniq.length <= nBins) {
      e = uniq.slice(0, -1).map((v, k) => (v + uniq[k + 1]) / 2);
    } else {
      const set = new Set<number>();
      for (let b = 1; b < nBins; b++) {
        const q = sorted[Math.floor((b / nBins) * (n - 1))];
        set.add(q);
      }
      e = Array.from(set).sort((a, b) => a - b);
    }
    edges.push(e);
    const c = new Uint8Array(n);
    for (let i = 0; i < n; i++) c[i] = binOf(vals[i], e);
    codes.push(c);
  }
  return { codes, edges };
}

function binOf(v: number, e: number[]): number {
  let lo = 0;
  let hi = e.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (v <= e[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function growTree(
  bin: Binned,
  g: Float64Array,
  h: Float64Array,
  rows: number[],
  cols: number[],
  prm: GbmParams,
): Tree {
  const t: Tree = { feature: [], threshold: [], left: [], right: [], value: [] };
  const nb = prm.bins + 1;
  const gH = new Float64Array(nb);
  const hH = new Float64Array(nb);
  const cH = new Int32Array(nb);

  const make = (idx: number[], depth: number): number => {
    let G = 0;
    let H = 0;
    for (const i of idx) {
      G += g[i];
      H += h[i];
    }
    const node = t.feature.length;
    t.feature.push(-1);
    t.threshold.push(0);
    t.left.push(-1);
    t.right.push(-1);
    t.value.push((-G / (H + prm.lambda)) * prm.learningRate);
    if (depth >= prm.maxDepth || idx.length < 2 * prm.minLeaf) return node;

    const parentScore = (G * G) / (H + prm.lambda);
    let bestGain = 1e-9;
    let bestF = -1;
    let bestB = -1;
    for (const f of cols) {
      gH.fill(0);
      hH.fill(0);
      cH.fill(0);
      const codes = bin.codes[f];
      for (const i of idx) {
        const b = codes[i];
        gH[b] += g[i];
        hH[b] += h[i];
        cH[b]++;
      }
      let gl = 0;
      let hl = 0;
      let cl = 0;
      const nEdges = bin.edges[f].length;
      for (let b = 0; b < nEdges; b++) {
        gl += gH[b];
        hl += hH[b];
        cl += cH[b];
        const cr = idx.length - cl;
        if (cl < prm.minLeaf) continue;
        if (cr < prm.minLeaf) break;
        const gr = G - gl;
        const hr = H - hl;
        const gain = (gl * gl) / (hl + prm.lambda) + (gr * gr) / (hr + prm.lambda) - parentScore;
        if (gain > bestGain) {
          bestGain = gain;
          bestF = f;
          bestB = b;
        }
      }
    }
    if (bestF < 0) return node;
    const codes = bin.codes[bestF];
    const L: number[] = [];
    const R: number[] = [];
    for (const i of idx) (codes[i] <= bestB ? L : R).push(i);
    t.feature[node] = bestF;
    t.threshold[node] = bin.edges[bestF][bestB];
    const l = make(L, depth + 1);
    const r = make(R, depth + 1);
    t.left[node] = l;
    t.right[node] = r;
    return node;
  };
  make(rows, 0);
  return t;
}

function treePredict(t: Tree, x: number[]): number {
  let n = 0;
  while (t.feature[n] !== -1) n = x[t.feature[n]] <= t.threshold[n] ? t.left[n] : t.right[n];
  return t.value[n];
}

/** Adds Saabas contributions of one tree into contrib (length p) and returns root value. */
function treeContrib(t: Tree, x: number[], contrib: number[]): number {
  let n = 0;
  while (t.feature[n] !== -1) {
    const f = t.feature[n];
    const c = x[f] <= t.threshold[n] ? t.left[n] : t.right[n];
    contrib[f] += t.value[c] - t.value[n];
    n = c;
  }
  return t.value[0];
}

function sampleIdx(rng: Rng, n: number, frac: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (rng.next() < frac) out.push(i);
  return out.length ? out : [0];
}

// ---------------------------------------------------------------- regression

export interface RegModel {
  kind: "reg";
  base: number;
  trees: Tree[];
  featureNames: string[];
  gain: number[];
}

export function trainRegressor(
  X: number[][],
  y: number[],
  featureNames: string[],
  params: Partial<GbmParams> = {},
  weights?: number[],
): RegModel {
  const prm = { ...DEFAULT_PARAMS, ...params };
  const n = X.length;
  const p = X[0].length;
  const rng = new Rng(prm.seed);
  const bin = buildBins(X, prm.bins);
  const w = weights ?? new Array(n).fill(1);
  const wsum = w.reduce((a, b) => a + b, 0);
  const base = y.reduce((s, v, i) => s + v * w[i], 0) / wsum;
  const pred = new Float64Array(n).fill(base);
  const g = new Float64Array(n);
  const h = new Float64Array(n);
  const trees: Tree[] = [];
  const gain = new Array(p).fill(0);
  for (let r = 0; r < prm.rounds; r++) {
    for (let i = 0; i < n; i++) {
      g[i] = (pred[i] - y[i]) * w[i];
      h[i] = w[i];
    }
    const rows = sampleIdx(rng, n, prm.rowSample);
    const cols = sampleIdx(rng, p, prm.colSample);
    const t = growTree(bin, g, h, rows, cols, prm);
    trees.push(t);
    for (let i = 0; i < n; i++) pred[i] += treePredict(t, X[i]);
    for (let k = 0; k < t.feature.length; k++) if (t.feature[k] >= 0) gain[t.feature[k]] += 1;
  }
  return { kind: "reg", base, trees, featureNames, gain };
}

export function predictReg(m: RegModel, x: number[]): number {
  let s = m.base;
  for (const t of m.trees) s += treePredict(t, x);
  return s;
}

export function explainReg(m: RegModel, x: number[]): { base: number; contrib: number[]; pred: number } {
  const contrib = new Array(x.length).fill(0);
  let base = m.base;
  for (const t of m.trees) base += treeContrib(t, x, contrib);
  const pred = base + contrib.reduce((a, b) => a + b, 0);
  return { base, contrib, pred };
}

// ---------------------------------------------------------------- multiclass

export interface ClsModel {
  kind: "cls";
  classes: string[];
  base: number[];
  trees: Tree[][]; // [round][class]
  featureNames: string[];
  gain: number[];
  /** post-hoc per-class score multipliers tuned for macro-F1 */
  classScale: number[];
}

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function trainClassifier(
  X: number[][],
  y: number[],
  classes: string[],
  featureNames: string[],
  params: Partial<GbmParams> = {},
  classWeightPower = 0.5,
): ClsModel {
  const prm = { ...DEFAULT_PARAMS, ...params };
  const n = X.length;
  const p = X[0].length;
  const K = classes.length;
  const rng = new Rng(prm.seed);
  const bin = buildBins(X, prm.bins);
  const counts = new Array(K).fill(0);
  for (const v of y) counts[v]++;
  const cw = counts.map((c) => Math.pow(n / (K * Math.max(1, c)), classWeightPower));
  const base = counts.map((c) => Math.log((c + 1) / (n + K)));
  const F: Float64Array[] = Array.from({ length: K }, (_, k) => new Float64Array(n).fill(base[k]));
  const g = new Float64Array(n);
  const h = new Float64Array(n);
  const trees: Tree[][] = [];
  const gain = new Array(p).fill(0);
  for (let r = 0; r < prm.rounds; r++) {
    const P: number[][] = new Array(n);
    for (let i = 0; i < n; i++) {
      const z = new Array(K);
      for (let k = 0; k < K; k++) z[k] = F[k][i];
      P[i] = softmax(z);
    }
    const rows = sampleIdx(rng, n, prm.rowSample);
    const cols = sampleIdx(rng, p, prm.colSample);
    const round: Tree[] = [];
    for (let k = 0; k < K; k++) {
      for (let i = 0; i < n; i++) {
        const wi = cw[y[i]];
        const pk = P[i][k];
        g[i] = (pk - (y[i] === k ? 1 : 0)) * wi;
        h[i] = Math.max(pk * (1 - pk), 1e-6) * wi;
      }
      const t = growTree(bin, g, h, rows, cols, prm);
      round.push(t);
      for (let i = 0; i < n; i++) F[k][i] += treePredict(t, X[i]);
      for (let q = 0; q < t.feature.length; q++) if (t.feature[q] >= 0) gain[t.feature[q]] += 1;
    }
    trees.push(round);
  }
  return { kind: "cls", classes, base, trees, featureNames, gain, classScale: new Array(K).fill(1) };
}

export function predictProba(m: ClsModel, x: number[]): number[] {
  const z = m.base.slice();
  for (const round of m.trees) for (let k = 0; k < z.length; k++) z[k] += treePredict(round[k], x);
  return softmax(z);
}

export function decide(m: ClsModel, proba: number[]): number {
  let best = 0;
  let bv = -1;
  for (let k = 0; k < proba.length; k++) {
    const v = proba[k] * m.classScale[k];
    if (v > bv) {
      bv = v;
      best = k;
    }
  }
  return best;
}

/** Log-odds contributions for one class. */
export function explainClass(m: ClsModel, x: number[], k: number): { contrib: number[]; base: number } {
  const contrib = new Array(x.length).fill(0);
  let base = m.base[k];
  for (const round of m.trees) base += treeContrib(round[k], x, contrib);
  return { contrib, base };
}

export function importance(gain: number[], names: string[]): { feature: string; share: number }[] {
  const tot = gain.reduce((a, b) => a + b, 0) || 1;
  return names
    .map((f, i) => ({ feature: f, share: gain[i] / tot }))
    .sort((a, b) => b.share - a.share);
}
