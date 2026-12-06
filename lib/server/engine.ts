// Training, validation, conformal ranges and scoring for NIRIKSHA.

import { IRR_CLASSES, type IrrClass, MONTHS, type FeederType } from "../domain";
import type { Consumer, Dataset, Feeder, FeederMonth, Inspection } from "./data";
import { TARIFF, loadProfile, physicsTechLoss, profileStats } from "./data";
import {
  CONSUMER_FEATURES,
  FEEDER_FEATURES,
  buildNeighbourIndex,
  consumerRow,
  describeConsumerFeature,
  describeFeederFeature,
  feederContext,
  feederRow,
  type FeederContext,
} from "./features";
import {
  type ClsModel,
  type RegModel,
  decide,
  explainClass,
  explainReg,
  importance,
  predictProba,
  predictReg,
  trainClassifier,
  trainRegressor,
} from "./ml/gbm";
import { confusion, groupKFold, macroF1, perClassF1, quantile, wape } from "./ml/metrics";

const BE_PARAMS = { rounds: 140, learningRate: 0.08, maxDepth: 4, minLeaf: 14, lambda: 3, rowSample: 0.8, colSample: 0.85, bins: 32 };
const CLS_PARAMS = { rounds: 60, learningRate: 0.12, maxDepth: 3, minLeaf: 18, lambda: 2, rowSample: 0.7, colSample: 0.8, bins: 24 };
const AMT_PARAMS = { rounds: 90, learningRate: 0.08, maxDepth: 3, minLeaf: 16, lambda: 3, rowSample: 0.8, colSample: 0.85, bins: 24 };
const K_FOLDS = 5;
const ALPHA = 0.1; // 90% conformal ranges

export interface Models {
  version: number;
  trainedAt: string;
  be: RegModel;
  beQ: Record<FeederType, number>; // Mondrian conformal half-width on BE
  cls: ClsModel;
  amt: RegModel; // log1p(₹) given features + class one-hot
  amtQ: number;
  amtSmear: number;
  ctx: Map<string, FeederContext>;
  metrics: ValidationReport;
  /** out-of-fold BE predictions keyed `${feeder}|${m}` */
  oofBE: Map<string, number>;
}

export interface ValidationReport {
  be: {
    wapeModel: number;
    wapeBaseline: number;
    baselineFactor: number;
    coverage: number;
    byType: { type: FeederType; wapeModel: number; wapeBaseline: number; n: number }[];
    robustness: { name: string; wape: number }[];
    importance: { feature: string; share: number }[];
    nRows: number;
    nFeeders: number;
  };
  cls: {
    macroF1Model: number;
    macroF1Baseline: number;
    macroF1Untuned: number;
    perClass: { cls: IrrClass; precision: number; recall: number; f1: number; support: number; f1Baseline: number }[];
    confusion: number[][];
    importance: { feature: string; share: number }[];
    classScale: number[];
    nRows: number;
  };
  field: {
    perHundredModel: number;
    perHundredToday: number;
    perHundredRandom: number;
    hitRateModel: number;
    hitRateToday: number;
    capacityShare: number;
    gains: { x: number; model: number; today: number; random: number }[];
    amtCoverage: number;
  };
}

// ------------------------------------------------------------------ helpers

const feederMap = (ds: Dataset) => new Map(ds.feeders.map((f) => [f.code, f]));
const consumerMap = (ds: Dataset) => new Map(ds.consumers.map((c) => [c.id, c]));

function amtRow(base: number[], k: number): number[] {
  return [...base, ...IRR_CLASSES.map((_, j) => (j === k ? 1 : 0))];
}
const AMT_FEATURES = [...CONSUMER_FEATURES, ...IRR_CLASSES.map((c) => `class_${c}`)];

// ------------------------------------------------------------------ BE model

function fitBE(ds: Dataset, rows: FeederMonth[], fm: Map<string, Feeder>, seed: number) {
  const nb = buildNeighbourIndex(rows, fm);
  const X = rows.map((r) => feederRow(r, fm.get(r.feeder)!, nb, true));
  const y = rows.map((r) => r.billedMWh / r.inputMWh);
  const w = rows.map((r) => r.inputMWh / 1000);
  const model = trainRegressor(X, y, [...FEEDER_FEATURES], { ...BE_PARAMS, seed }, w);
  const factor = rows.reduce((s, r) => s + r.billedMWh, 0) / rows.reduce((s, r) => s + r.inputMWh, 0);
  return { model, nb, factor };
}

/** Give the event loop a turn so HTTP requests keep flowing while the models train. */
const tick = () => new Promise<void>((r) => setImmediate(r));

async function evalBE(ds: Dataset, fm: Map<string, Feeder>, rows: FeederMonth[], seed: number, dropMonths?: Set<number>, dropFeederShare = 0) {
  const folds = groupKFold(
    rows.map((r) => r.feeder),
    K_FOLDS,
    seed,
  );
  const pred = new Array(rows.length).fill(0);
  const base = new Array(rows.length).fill(0);
  const absRes = new Array(rows.length).fill(0);
  for (let k = 0; k < K_FOLDS; k++) {
    let train = rows.filter((_, i) => folds[i] !== k);
    if (dropMonths) train = train.filter((r) => !dropMonths.has(r.m));
    if (dropFeederShare > 0) {
      const feeders = Array.from(new Set(train.map((r) => r.feeder)));
      const drop = new Set(feeders.filter((_, i) => (i * 7919) % 100 < dropFeederShare * 100));
      train = train.filter((r) => !drop.has(r.feeder));
    }
    await tick();
    const { model, nb, factor } = fitBE(ds, train, fm, seed + k);
    rows.forEach((r, i) => {
      if (folds[i] !== k) return;
      const x = feederRow(r, fm.get(r.feeder)!, nb, false);
      const be = Math.min(0.995, Math.max(0.2, predictReg(model, x)));
      pred[i] = be * r.inputMWh;
      base[i] = factor * r.inputMWh;
      absRes[i] = Math.abs(r.billedMWh / r.inputMWh - be);
    });
  }
  return { pred, base, absRes, folds };
}

// ------------------------------------------------------------------ classifier + amount

interface InspRow {
  insp: Inspection;
  x: number[];
  y: number;
  feeder: string;
  division: string;
}

function inspectionRows(ds: Dataset, ctx: Map<string, FeederContext>): InspRow[] {
  const fm = feederMap(ds);
  const cm = consumerMap(ds);
  return ds.inspections.map((insp) => {
    const c = cm.get(insp.consumer)!;
    const f = fm.get(c.feeder)!;
    return { insp, x: consumerRow(c, f, ctx.get(f.code)!), y: IRR_CLASSES.indexOf(insp.result), feeder: f.code, division: f.division };
  });
}

function fitAmount(rows: InspRow[], seed: number) {
  const irr = rows.filter((r) => r.insp.result !== "NOIRR" && r.insp.assessedRs > 0);
  const X = irr.map((r) => amtRow(r.x, r.y));
  const y = irr.map((r) => Math.log1p(r.insp.assessedRs));
  const model = trainRegressor(X, y, AMT_FEATURES, { ...AMT_PARAMS, seed });
  // Duan smearing for unbiased back-transform
  let s = 0;
  for (let i = 0; i < X.length; i++) s += Math.exp(y[i] - predictReg(model, X[i]));
  return { model, smear: s / X.length, X, y };
}

function expectedRs(cls: ClsModel, amt: RegModel, smear: number, x: number[], proba?: number[]) {
  const p = proba ?? predictProba(cls, x);
  let e = 0;
  const perClass: number[] = [];
  for (let k = 0; k < IRR_CLASSES.length; k++) {
    if (IRR_CLASSES[k] === "NOIRR") {
      perClass.push(0);
      continue;
    }
    const v = Math.expm1(predictReg(amt, amtRow(x, k))) * smear;
    perClass.push(v);
    e += p[k] * v;
  }
  return { e, p, perClass };
}

function tuneClassScale(y: number[], P: number[][], K: number): number[] {
  const scale = new Array(K).fill(1);
  const grid = [0.4, 0.55, 0.7, 0.85, 1, 1.2, 1.45, 1.75, 2.1, 2.6, 3.2];
  const score = () => {
    const pred = P.map((p) => {
      let b = 0;
      let bv = -1;
      for (let k = 0; k < K; k++) if (p[k] * scale[k] > bv) {
        bv = p[k] * scale[k];
        b = k;
      }
      return b;
    });
    return macroF1(y, pred, K);
  };
  let best = score();
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < K; k++) {
      let bk = scale[k];
      for (const g of grid) {
        scale[k] = g;
        const s = score();
        if (s > best + 1e-6) {
          best = s;
          bk = g;
        }
      }
      scale[k] = bk;
    }
  }
  return scale;
}

async function oofClassifier(rows: InspRow[], seed: number) {
  const K = IRR_CLASSES.length;
  const folds = groupKFold(
    rows.map((r) => r.feeder),
    K_FOLDS,
    seed,
  );
  const P: number[][] = new Array(rows.length);
  const E: number[] = new Array(rows.length);
  const baseline: number[] = new Array(rows.length);
  const amtAbsRes: number[] = [];
  for (let k = 0; k < K_FOLDS; k++) {
    await tick();
    const tr = rows.filter((_, i) => folds[i] !== k);
    const cls = trainClassifier(
      tr.map((r) => r.x),
      tr.map((r) => r.y),
      IRR_CLASSES,
      [...CONSUMER_FEATURES],
      { ...CLS_PARAMS, seed: seed + k },
    );
    const amt = fitAmount(tr, seed + k);
    // baseline: most common class per division in the training fold
    const divMode = new Map<string, number>();
    const cnt = new Map<string, number[]>();
    for (const r of tr) {
      const a = cnt.get(r.division) ?? new Array(K).fill(0);
      a[r.y]++;
      cnt.set(r.division, a);
    }
    for (const [d, a] of cnt) divMode.set(d, a.indexOf(Math.max(...a)));
    rows.forEach((r, i) => {
      if (folds[i] !== k) return;
      const ex = expectedRs(cls, amt.model, amt.smear, r.x);
      P[i] = ex.p;
      E[i] = ex.e;
      baseline[i] = divMode.get(r.division) ?? 0;
      if (r.insp.result !== "NOIRR" && r.insp.assessedRs > 0) {
        amtAbsRes.push(Math.abs(Math.log1p(r.insp.assessedRs) - predictReg(amt.model, amtRow(r.x, r.y))));
      }
    });
  }
  return { P, E, baseline, amtAbsRes };
}

// ------------------------------------------------------------------ train everything

export type TrainProgress = (pct: number, step: string) => void;

export async function trainAll(ds: Dataset, version: number, log: (s: string) => void = () => {}, progress: TrainProgress = () => {}): Promise<Models> {
  const t0 = Date.now();
  progress(0.02, "Cross-validating billing-efficiency model");
  const fm = feederMap(ds);
  const rows = ds.months;

  // --- BE: grouped CV by feeder
  const cv = await evalBE(ds, fm, rows, 11);
  const actual = rows.map((r) => r.billedMWh);
  const wapeModel = wape(actual, cv.pred);
  const wapeBaseline = wape(actual, cv.base);
  // cross-conformal coverage: q from other folds, checked on this fold
  let covered = 0;
  for (let k = 0; k < K_FOLDS; k++) {
    const byType = new Map<FeederType, number[]>();
    rows.forEach((r, i) => {
      if (cv.folds[i] === k) return;
      const t = fm.get(r.feeder)!.type;
      const a = byType.get(t) ?? [];
      a.push(cv.absRes[i]);
      byType.set(t, a);
    });
    rows.forEach((r, i) => {
      if (cv.folds[i] !== k) return;
      const q = quantile(byType.get(fm.get(r.feeder)!.type) ?? [0.1], 1 - ALPHA);
      if (cv.absRes[i] <= q) covered++;
    });
  }
  const byTypeRep = (["URBAN", "MIXED", "RURAL", "AGRI", "TRIBAL"] as FeederType[]).map((type) => {
    const idx = rows.map((r, i) => (fm.get(r.feeder)!.type === type ? i : -1)).filter((i) => i >= 0);
    return {
      type,
      n: new Set(idx.map((i) => rows[i].feeder)).size,
      wapeModel: wape(idx.map((i) => actual[i]), idx.map((i) => cv.pred[i])),
      wapeBaseline: wape(idx.map((i) => actual[i]), idx.map((i) => cv.base[i])),
    };
  });
  log(`BE CV done ${Date.now() - t0}ms`);
  progress(0.2, "Robustness tests (months and feeders removed)");

  const dropMonths = await evalBE(ds, fm, rows, 11, new Set([10, 11, 17]));
  const dropFeeders = await evalBE(ds, fm, rows, 11, undefined, 0.2);
  const robustness = [
    { name: "All months, all feeders", wape: wapeModel },
    { name: "3 months removed (incl. cyclone)", wape: wape(actual, dropMonths.pred) },
    { name: "20% of training feeders removed", wape: wape(actual, dropFeeders.pred) },
  ];
  log(`robustness done ${Date.now() - t0}ms`);
  progress(0.45, "Training irregularity classifier (repeated grouped CV)");
  await tick();

  const final = fitBE(ds, rows, fm, 99);
  const beQ = {} as Record<FeederType, number>;
  for (const t of ["URBAN", "MIXED", "RURAL", "AGRI", "TRIBAL"] as FeederType[]) {
    beQ[t] = quantile(
      rows.map((r, i) => (fm.get(r.feeder)!.type === t ? cv.absRes[i] : NaN)).filter((v) => !Number.isNaN(v)),
      1 - ALPHA,
    );
  }
  const oofBE = new Map<string, number>();
  rows.forEach((r, i) => oofBE.set(`${r.feeder}|${r.m}`, cv.pred[i] / r.inputMWh));

  // --- classifier: grouped CV by feeder (so consumers are never shared)
  const ctx = feederContext(ds);
  const irows = inspectionRows(ds, ctx);
  const K = IRR_CLASSES.length;
  const y = irows.map((r) => r.y);
  const oofA = await oofClassifier(irows, 21);
  progress(0.65, "Tuning class thresholds for macro-F1");
  // tune per-class thresholds on one CV repetition, evaluate on another (repeated CV)
  const scale = tuneClassScale(y, oofA.P, K);
  await tick();
  const oofB = await oofClassifier(irows, 37);
  log(`classifier CV done ${Date.now() - t0}ms`);
  progress(0.88, "Fitting final models on all data");
  await tick();
  const argmax = (p: number[], s: number[]) => {
    let b = 0;
    let bv = -1;
    for (let k = 0; k < K; k++) if (p[k] * s[k] > bv) {
      bv = p[k] * s[k];
      b = k;
    }
    return b;
  };
  const predTuned = oofB.P.map((p) => argmax(p, scale));
  const predUntuned = oofB.P.map((p) => argmax(p, new Array(K).fill(1)));
  const cm = confusion(y, predTuned, K);
  const pcs = perClassF1(cm);
  const pcsBase = perClassF1(confusion(y, oofB.baseline, K));

  // --- field value: ₹ per 100 inspections if squads could only do 30% of these visits
  const n = irows.length;
  const rs = irows.map((r) => r.insp.assessedRs);
  const capacity = Math.round(n * 0.3);
  const byModel = irows.map((_, i) => i).sort((a, b) => oofB.E[b] - oofB.E[a]);
  const srcRank = (s: Inspection["source"]) => (s === "TIP_OFF" ? 0 : s === "PAST_SUSPICION" ? 1 : 2);
  const byToday = irows
    .map((_, i) => i)
    .sort((a, b) => srcRank(irows[a].insp.source) - srcRank(irows[b].insp.source) || ((a * 2654435761) % 1000) - ((b * 2654435761) % 1000));
  const byRandom = irows.map((_, i) => i).sort((a, b) => ((a * 40503) % 997) - ((b * 40503) % 997));
  const sumTop = (ord: number[], m: number) => ord.slice(0, m).reduce((s, i) => s + rs[i], 0);
  const hits = (ord: number[], m: number) => ord.slice(0, m).filter((i) => irows[i].insp.result !== "NOIRR").length / m;
  const gains: ValidationReport["field"]["gains"] = [];
  const total = rs.reduce((a, b) => a + b, 0);
  for (let s = 0; s <= 20; s++) {
    const m = Math.round((n * s) / 20);
    gains.push({ x: s / 20, model: sumTop(byModel, m) / total, today: sumTop(byToday, m) / total, random: sumTop(byRandom, m) / total });
  }
  const amtQ = quantile(oofA.amtAbsRes, 0.8);
  const amtCoverage = oofB.amtAbsRes.filter((v) => v <= amtQ).length / Math.max(1, oofB.amtAbsRes.length);

  // --- final classifier + amount models on all data
  const cls = trainClassifier(
    irows.map((r) => r.x),
    y,
    IRR_CLASSES,
    [...CONSUMER_FEATURES],
    { ...CLS_PARAMS, seed: 5 },
  );
  cls.classScale = scale;
  await tick();
  const amt = fitAmount(irows, 5);
  log(`all models trained ${Date.now() - t0}ms`);
  progress(1, "Ready");

  return {
    version,
    trainedAt: new Date().toISOString(),
    be: final.model,
    beQ,
    cls,
    amt: amt.model,
    amtQ,
    amtSmear: amt.smear,
    ctx,
    oofBE,
    metrics: {
      be: {
        wapeModel,
        wapeBaseline,
        baselineFactor: final.factor,
        coverage: covered / rows.length,
        byType: byTypeRep,
        robustness,
        importance: importance(final.model.gain, [...FEEDER_FEATURES]).slice(0, 10),
        nRows: rows.length,
        nFeeders: ds.feeders.length,
      },
      cls: {
        macroF1Model: macroF1(y, predTuned, K),
        macroF1Untuned: macroF1(y, predUntuned, K),
        macroF1Baseline: macroF1(y, oofB.baseline, K),
        perClass: pcs.map((p, k) => ({ cls: IRR_CLASSES[k], ...p, f1Baseline: pcsBase[k].f1 })),
        confusion: cm,
        importance: importance(cls.gain, [...CONSUMER_FEATURES]).slice(0, 10),
        classScale: scale,
        nRows: n,
      },
      field: {
        perHundredModel: (sumTop(byModel, capacity) / capacity) * 100,
        perHundredToday: (sumTop(byToday, capacity) / capacity) * 100,
        perHundredRandom: (sumTop(byRandom, capacity) / capacity) * 100,
        hitRateModel: hits(byModel, capacity),
        hitRateToday: hits(byToday, capacity),
        capacityShare: 0.3,
        gains,
        amtCoverage,
      },
    },
  };
}

// ------------------------------------------------------------------ scoring

export interface Reason {
  text: string;
  impact: number; // signed; positive = raises risk / lowers BE
}

export interface ConsumerScore {
  id: string;
  feeder: string;
  division: string;
  dt: string;
  category: Consumer["category"];
  sanctionedKW: number;
  meter: Consumer["meter"];
  pIrregular: number;
  topClass: IrrClass;
  proba: Record<IrrClass, number>;
  expectedRs: number;
  rangeRs: [number, number];
  expectedKWh: number;
  reasons: Reason[];
  monthsSinceInspected: number | null;
  kwh12: number[];
}

export function scoreConsumer(models: Models, ds: Dataset, c: Consumer, fm?: Map<string, Feeder>): ConsumerScore {
  const f = (fm ?? feederMap(ds)).get(c.feeder)!;
  const x = consumerRow(c, f, models.ctx.get(f.code)!);
  const { e, p, perClass } = expectedRs(models.cls, models.amt, models.amtSmear, x);
  const q = Math.exp(models.amtQ);
  let lo = 0;
  let hi = 0;
  for (let k = 0; k < IRR_CLASSES.length; k++) {
    lo += p[k] * (perClass[k] / q);
    hi += p[k] * (perClass[k] * q);
  }
  const noirr = IRR_CLASSES.indexOf("NOIRR");
  const pIrr = 1 - p[noirr];
  const decided = decide(models.cls, p);
  // explain the most likely irregular class
  let topIrr = 0;
  for (let k = 0; k < IRR_CLASSES.length; k++) if (k !== noirr && p[k] > p[topIrr]) topIrr = k;
  if (topIrr === noirr) topIrr = 0;
  const ex = explainClass(models.cls, x, topIrr);
  const exNo = explainClass(models.cls, x, noirr);
  const reasons: Reason[] = [];
  const names = [...CONSUMER_FEATURES];
  const agg = names.map((name, j) => ({ name, j, impact: ex.contrib[j] - exNo.contrib[j] }));
  agg.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  for (const a of agg) {
    if (reasons.length >= 5) break;
    if (Math.abs(a.impact) < 0.03) continue;
    const text = describeConsumerFeature(a.name, x[a.j], c);
    if (!text || reasons.some((r) => r.text === text)) continue;
    reasons.push({ text, impact: +a.impact.toFixed(3) });
  }
  const tariff = TARIFF[c.category];
  return {
    id: c.id,
    feeder: c.feeder,
    division: c.division,
    dt: c.dt,
    category: c.category,
    sanctionedKW: c.sanctionedKW,
    meter: c.meter,
    pIrregular: pIrr,
    topClass: IRR_CLASSES[decided === noirr ? topIrr : decided],
    proba: Object.fromEntries(IRR_CLASSES.map((k, i) => [k, p[i]])) as Record<IrrClass, number>,
    expectedRs: Math.round(e),
    rangeRs: [Math.round(lo), Math.round(hi)],
    expectedKWh: Math.round(e / (tariff * 2)),
    reasons,
    monthsSinceInspected: c.monthsSinceInspected,
    kwh12: c.kwh12,
  };
}

export function candidatePool(ds: Dataset): Consumer[] {
  return ds.consumers.filter((c) => c.monthsSinceInspected === null || c.monthsSinceInspected > 12);
}

// ------------------------------------------------------------------ feeder analytics

export interface FeederSummary {
  code: string;
  division: string;
  type: FeederType;
  lengthKm: number;
  consumers: number;
  dtCount: number;
  suspected: boolean;
  sensitive: boolean;
  inputMWh: number;
  billedMWh: number;
  billedRs: number;
  collectedRs: number;
  be: number;
  ce: number;
  atc: number;
  techPct: number;
  commercialPct: number;
  collectionPct: number;
  expectedBE: number;
  expectedRange: [number, number];
  gap: number; // actual - expected (negative = worse than physics + peers explain)
  lossMWh: number;
  lossRs: number;
  trend: number[]; // AT&C last 12 months
  inspections12: number;
  remedies: Remedy[];
}

export interface Remedy {
  kind: "TECHNICAL" | "COMMERCIAL" | "BILLING" | "COLLECTION";
  title: string;
  detail: string;
  valueRs: number;
}

const AVG_TARIFF: Record<FeederType, number> = { URBAN: 6.3, MIXED: 5.6, RURAL: 4.6, AGRI: 3.4, TRIBAL: 4.2 };

export function latestWindow(): number[] {
  return Array.from({ length: 12 }, (_, i) => MONTHS.length - 12 + i);
}

export function feederSummaries(ds: Dataset, models: Models): FeederSummary[] {
  const win = new Set(latestWindow());
  const byFeeder = new Map<string, FeederMonth[]>();
  for (const r of ds.months) {
    const a = byFeeder.get(r.feeder) ?? [];
    a.push(r);
    byFeeder.set(r.feeder, a);
  }
  const insp12 = new Map<string, number>();
  for (const i of ds.inspections) if (i.m >= MONTHS.length - 12) insp12.set(i.feeder, (insp12.get(i.feeder) ?? 0) + 1);

  return ds.feeders.map((f) => {
    const all = byFeeder.get(f.code)!;
    const rs = all.filter((r) => win.has(r.m));
    const input = rs.reduce((s, r) => s + r.inputMWh, 0);
    const billed = rs.reduce((s, r) => s + r.billedMWh, 0);
    const billedRs = rs.reduce((s, r) => s + r.billedRs, 0);
    const coll = rs.reduce((s, r) => s + r.collectedRs, 0);
    const be = billed / input;
    const ce = coll / billedRs;
    const atc = 1 - be * ce;
    let tech = 0;
    for (const r of rs) tech += physicsTechLoss(f.lengthKm, f.type, r.inputMWh / (24 * 30.4), r.lf) * r.inputMWh;
    const techPct = tech / input;
    const expected = rs.reduce((s, r) => s + (models.oofBE.get(`${f.code}|${r.m}`) ?? be) * r.inputMWh, 0) / input;
    const q = models.beQ[f.type];
    const commercialPct = Math.max(0, 1 - be - techPct);
    const collectionPct = be * (1 - ce);
    const tariff = AVG_TARIFF[f.type];
    const remedies: Remedy[] = [];
    const night = rs.reduce((s, r) => s + r.nightRatio, 0) / rs.length;
    if (commercialPct > 0.06) {
      const recoverable = input * Math.min(commercialPct, 0.25) * 0.3;
      remedies.push({
        kind: "COMMERCIAL",
        title: night > 0.9 ? "De-hooking drive + AB cable on hotspot DTs" : "Targeted meter inspections",
        detail:
          night > 0.9
            ? `Night load is ${night.toFixed(2)}× average: unmetered evening/night draw. Replace bare LT with aerial bunched cable on the worst DTs.`
            : `Commercial loss ${(commercialPct * 100).toFixed(1)}% after physics-based technical loss. Use the raid planner for this feeder.`,
        valueRs: recoverable * 1000 * tariff,
      });
    }
    if (techPct > 0.075) {
      remedies.push({
        kind: "TECHNICAL",
        title: f.lengthKm > 45 ? "Split feeder / add 33/11 kV source" : "Reconductor + capacitor bank",
        detail: `Load-curve physics gives ${(techPct * 100).toFixed(1)}% technical loss on ${f.lengthKm} km. Halving LT length cuts I²R loss roughly in half.`,
        valueRs: input * (techPct - 0.06) * 0.5 * 1000 * tariff,
      });
    }
    const provisional = ds.consumers.filter((c) => c.feeder === f.code && c.provisionalBills > 3).length;
    if (provisional > 4) {
      remedies.push({
        kind: "BILLING",
        title: "Replace defective meters, stop provisional billing",
        detail: `${provisional} sampled consumers billed on average for 4+ months. Prioritise smart meters (RDSS) on this feeder.`,
        valueRs: input * 0.012 * 1000 * tariff,
      });
    }
    if (ce < 0.93) {
      remedies.push({
        kind: "COLLECTION",
        title: "Collection camp and prepaid conversion",
        detail: `Only ${(ce * 100).toFixed(1)}% of billed revenue is collected. Target chronic arrears with prepaid smart meters.`,
        valueRs: billedRs * (0.96 - ce) * 0.5,
      });
    }
    remedies.sort((a, b) => b.valueRs - a.valueRs);
    const trend = latestWindow().map((m) => {
      const r = all.find((x) => x.m === m)!;
      return 1 - (r.billedMWh / r.inputMWh) * (r.collectedRs / r.billedRs);
    });
    return {
      code: f.code,
      division: f.division,
      type: f.type,
      lengthKm: f.lengthKm,
      consumers: f.consumers,
      dtCount: f.dtCount,
      suspected: f.suspected,
      sensitive: f.sensitive,
      inputMWh: input,
      billedMWh: billed,
      billedRs,
      collectedRs: coll,
      be,
      ce,
      atc,
      techPct,
      commercialPct,
      collectionPct,
      expectedBE: expected,
      expectedRange: [Math.max(0, expected - q), Math.min(1, expected + q)],
      gap: be - expected,
      lossMWh: input - billed,
      lossRs: (input - billed) * 1000 * tariff + (billedRs - coll),
      trend,
      inspections12: insp12.get(f.code) ?? 0,
      remedies,
    };
  });
}

export function feederDetail(ds: Dataset, models: Models, code: string) {
  const fm = feederMap(ds);
  const f = fm.get(code);
  if (!f) return null;
  const rows = ds.months.filter((r) => r.feeder === code).sort((a, b) => a.m - b.m);
  const nb = buildNeighbourIndex(ds.months, fm);
  const q = models.beQ[f.type];
  const series = rows.map((r) => {
    const oof = models.oofBE.get(`${code}|${r.m}`) ?? 0;
    return {
      month: MONTHS[r.m],
      inputMWh: r.inputMWh,
      billedMWh: r.billedMWh,
      be: r.billedMWh / r.inputMWh,
      ce: r.collectedRs / r.billedRs,
      expected: oof,
      lo: Math.max(0, oof - q),
      hi: Math.min(1, oof + q),
      techPct: physicsTechLoss(f.lengthKm, f.type, r.inputMWh / (24 * 30.4), r.lf),
      cyclone: r.cyclone,
    };
  });
  const last = rows[rows.length - 1];
  const x = feederRow(last, f, nb, true);
  const ex = explainReg(models.be, x);
  const drivers = [...FEEDER_FEATURES]
    .map((name, j) => ({ name, j, impact: -ex.contrib[j] }))
    .filter((d) => !d.name.startsWith("moy"))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, 6)
    .map((d) => ({ text: describeFeederFeature(d.name, x[d.j]), impact: +d.impact.toFixed(4) }));
  const profile = loadProfile(f, last.m);
  const sameMonthPeers = ds.feeders.filter((p) => p.type === f.type && p.code !== f.code).slice(0, 12);
  const peerProfile = new Array(96).fill(0);
  for (const p of sameMonthPeers) {
    const pp = loadProfile(p, last.m);
    const avg = pp.reduce((a, b) => a + b, 0) / 96;
    pp.forEach((v, i) => (peerProfile[i] += v / avg / sameMonthPeers.length));
  }
  const st = profileStats(profile);
  return {
    series,
    drivers,
    baseBE: ex.base,
    predBE: ex.pred,
    profile,
    peerProfile: peerProfile.map((v) => v * st.avg),
    profileStats: st,
    profileMonth: MONTHS[last.m],
    profiles12: latestWindow().map((m) => ({ month: MONTHS[m], values: loadProfile(f, m).map((v) => +v.toFixed(3)) })),
  };
}
