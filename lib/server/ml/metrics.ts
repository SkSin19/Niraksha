import { Rng } from "../rng";

export function wape(actual: number[], pred: number[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < actual.length; i++) {
    num += Math.abs(actual[i] - pred[i]);
    den += Math.abs(actual[i]);
  }
  return den ? num / den : 0;
}

export function confusion(y: number[], p: number[], K: number): number[][] {
  const m = Array.from({ length: K }, () => new Array(K).fill(0));
  for (let i = 0; i < y.length; i++) m[y[i]][p[i]]++;
  return m;
}

export function perClassF1(cm: number[][]): { precision: number; recall: number; f1: number; support: number }[] {
  const K = cm.length;
  return Array.from({ length: K }, (_, k) => {
    const tp = cm[k][k];
    let fp = 0;
    let fn = 0;
    for (let j = 0; j < K; j++) {
      if (j !== k) {
        fp += cm[j][k];
        fn += cm[k][j];
      }
    }
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { precision, recall, f1, support: tp + fn };
  });
}

export function macroF1(y: number[], p: number[], K: number): number {
  const pc = perClassF1(confusion(y, p, K));
  return pc.reduce((s, c) => s + c.f1, 0) / K;
}

export function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  const pos = Math.min(s.length - 1, Math.max(0, Math.ceil(q * (s.length + 1)) - 1));
  return s[pos];
}

/** Assign each distinct group to one of k folds, balanced by shuffling. */
export function groupKFold(groups: string[], k: number, seed: number): number[] {
  const uniq = Array.from(new Set(groups));
  const rng = new Rng(seed);
  const shuffled = rng.shuffle(uniq);
  const fold = new Map<string, number>();
  shuffled.forEach((g, i) => fold.set(g, i % k));
  return groups.map((g) => fold.get(g)!);
}
