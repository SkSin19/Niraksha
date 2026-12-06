// Synthetic stand-in for the hackathon's masked datasets:
//   S3 feeder_energy_monthly, S3 enforcement_inspections, S1 15-minute feeder load.
// The generator encodes the physics and behaviour described in the concept note
// (long rural/tribal LT lines, cyclone damage, seasonal pump load, biased
// inspection records) so the models have realistic structure to learn.
// Replace `generateDataset()` with loaders for the real CSVs; nothing else changes.

import {
  CATEGORIES,
  DIVISIONS,
  type ConsumerCategory,
  type FeederType,
  type IrrClass,
  IRR_CLASSES,
  type MeterType,
  MONTHS,
} from "../domain";
import { Rng, clamp } from "./rng";

export interface Feeder {
  code: string;
  division: string;
  type: FeederType;
  lengthKm: number;
  dtCount: number;
  consumers: number;
  coastal: boolean;
  /** historically suspected area (where squads have always gone) */
  suspected: boolean;
  /** de-hooking here needs police support */
  sensitive: boolean;
  // hidden ground truth (never shown as "data", used for simulation only)
  _techBase: number;
  _theta: number;
  _beta: number;
  _ce: number;
  _baseMWh: number;
  _seed: number;
  /** share of theft that shows up in the 15-min shape (night/evening hooking) */
  _vis: number;
  /** unexplained loss (DT-level leakage, data errors) no feature can see */
  _hidden: number;
}

export interface FeederMonth {
  feeder: string;
  m: number; // month index into MONTHS
  inputMWh: number;
  billedMWh: number;
  billedRs: number;
  collectedRs: number;
  lf: number;
  nightRatio: number;
  eveRatio: number;
  peakMW: number;
  cyclone: boolean;
  // hidden truth
  _tech: number;
  _theft: number;
  _billing: number;
}

export interface Consumer {
  id: string;
  feeder: string;
  division: string;
  dt: string;
  category: ConsumerCategory;
  sanctionedKW: number;
  meter: MeterType;
  meterAge: number;
  kwh12: number[]; // last 12 months consumption
  avgKWh: number;
  drop: number; // 1 - recent6/prior6, clipped at 0
  zeroMonths: number;
  provisionalBills: number;
  arrearsMonths: number;
  dtPriorIrr: number; // irregularities booked in the same DT historically
  monthsSinceInspected: number | null;
  // hidden truth
  _class: IrrClass;
  _assessRs: number;
  _assessKWh: number;
}

export interface Inspection {
  id: string;
  consumer: string;
  feeder: string;
  division: string;
  m: number;
  result: IrrClass;
  assessedRs: number;
  assessedKWh: number;
  /** how the visit was picked under today's process */
  source: "TIP_OFF" | "PAST_SUSPICION" | "ROUTINE";
}

export interface Dataset {
  feeders: Feeder[];
  months: FeederMonth[];
  consumers: Consumer[];
  inspections: Inspection[];
}

export const TARIFF: Record<ConsumerCategory, number> = { DOM: 4.9, COM: 7.4, AGR: 1.6, IND: 6.6, INST: 6.1 };
const CAT_LF: Record<ConsumerCategory, number> = { DOM: 0.16, COM: 0.27, AGR: 0.22, IND: 0.36, INST: 0.2 };
const AVG_TARIFF: Record<FeederType, number> = { URBAN: 6.3, MIXED: 5.6, RURAL: 4.6, AGRI: 3.4, TRIBAL: 4.2 };

const TYPE_PARAMS: Record<
  FeederType,
  { len: [number, number]; mwh: [number, number]; theta: number; ce: number; cons: [number, number] }
> = {
  URBAN: { len: [6, 18], mwh: [1700, 3400], theta: 0.025, ce: 0.975, cons: [3500, 9000] },
  MIXED: { len: [14, 34], mwh: [1100, 2300], theta: 0.07, ce: 0.95, cons: [2500, 6000] },
  RURAL: { len: [28, 70], mwh: [450, 1150], theta: 0.13, ce: 0.9, cons: [1800, 4500] },
  AGRI: { len: [24, 60], mwh: [650, 1450], theta: 0.17, ce: 0.88, cons: [900, 2600] },
  TRIBAL: { len: [40, 95], mwh: [280, 780], theta: 0.2, ce: 0.84, cons: [1200, 3800] },
};

const DIV_THETA: Record<string, number> = {
  BRH: 0.9, CHT: 1.0, ASK: 1.15, BJN: 1.1, DGP: 1.05, RGD: 1.25, KPT: 1.2, JYP: 1.05,
};

const CYCLONE_MONTH = MONTHS.indexOf("2025-10");

export function monthOfYear(m: number): number {
  return Number(MONTHS[m].split("-")[1]);
}

function season(moy: number, type: FeederType): number {
  let s =
    moy >= 4 && moy <= 6 ? 1.22 : moy >= 7 && moy <= 9 ? 1.06 : moy >= 10 && moy <= 11 ? 0.96 : moy === 3 ? 1.06 : 0.84;
  if (type === "AGRI") s += moy >= 1 && moy <= 4 ? 0.32 : moy === 7 || moy === 8 ? 0.12 : 0;
  return s;
}

/** Pump/hooking season multiplier on theft. */
function theftSeason(moy: number, type: FeederType): number {
  if (type === "AGRI" || type === "TRIBAL" || type === "RURAL") return moy >= 1 && moy <= 5 ? 1.25 : moy >= 6 && moy <= 8 ? 0.95 : 0.85;
  return moy >= 4 && moy <= 6 ? 1.15 : 0.95;
}

/**
 * 96-point (15-minute) representative weekday profile, in MW. Deterministic for a
 * feeder/month so the UI can draw it without storing 70k rows.
 */
export function loadProfile(f: Feeder, m: number): number[] {
  const rng = new Rng(f._seed * 131 + m * 7 + 3);
  const moy = monthOfYear(m);
  const s = season(moy, f.type) * (1 + 0.0035 * m);
  const theft = f._theta * theftSeason(moy, f.type);
  const irrigation = f.type === "AGRI" ? (moy >= 1 && moy <= 4 ? 0.75 : moy === 7 || moy === 8 ? 0.35 : 0.1) : f.type === "RURAL" ? 0.12 : 0;
  const commercial = f.type === "URBAN" ? 0.45 : f.type === "MIXED" ? 0.25 : 0.08;
  const out: number[] = [];
  for (let q = 0; q < 96; q++) {
    const hr = q / 4;
    const morning = Math.exp(-((hr - 7.5) ** 2) / 2.2) * 0.32;
    const evening = Math.exp(-((hr - 20) ** 2) / 3.2) * 0.62;
    const day = hr > 9 && hr < 18 ? commercial * (0.8 + 0.2 * Math.sin(((hr - 9) / 9) * Math.PI)) : 0;
    const night = hr >= 22 || hr < 5 ? 1 : 0;
    const pump = night * irrigation;
    // hooking: unmetered load concentrated in evening and night
    const hook = theft * f._vis * (1.5 * Math.exp(-((hr - 21) ** 2) / 6) + 1.0 * night);
    const base = 0.38;
    out.push((base + morning + evening + day + pump + hook) * s * (1 + rng.normal(0, 0.035)));
  }
  const scale = (f._baseMWh * s) / (30 * 24) / (out.reduce((a, b) => a + b, 0) / 96);
  return out.map((v) => +(v * scale).toFixed(3));
}

export function profileStats(p: number[]) {
  const avg = p.reduce((a, b) => a + b, 0) / p.length;
  const peak = Math.max(...p);
  const mean = (a: number, b: number) => {
    let s = 0;
    for (let q = a; q < b; q++) s += p[q];
    return s / (b - a);
  };
  const night = mean(0, 20); // 00:00-05:00
  const eve = mean(72, 88); // 18:00-22:00
  const mid = mean(40, 64); // 10:00-16:00
  const lf = avg / peak;
  return { avg, peak, lf, llf: 0.3 * lf + 0.7 * lf * lf, nightRatio: night / avg, eveRatio: eve / mid };
}

/** Technical loss % from load shape: I²R loss ∝ peak²·LLF, so loss/energy ∝ avg·(0.3/LF + 0.7). */
export function physicsTechLoss(lengthKm: number, type: FeederType, avgMW: number, lf: number): number {
  const impedance = type === "URBAN" ? 0.8 : type === "MIXED" ? 1 : type === "TRIBAL" ? 1.25 : 1.15;
  const loading = Math.sqrt(Math.max(avgMW, 0.05)) / 1.6;
  return clamp(0.022 + 0.00105 * lengthKm * impedance * loading * (0.3 / lf + 0.7), 0.025, 0.24);
}

function round(v: number, d = 1) {
  const k = 10 ** d;
  return Math.round(v * k) / k;
}

export function generateDataset(seed = 2027): Dataset {
  const rng = new Rng(seed);
  const feeders: Feeder[] = [];
  const months: FeederMonth[] = [];
  const consumers: Consumer[] = [];
  const inspections: Inspection[] = [];

  let fseed = 1;
  for (const div of DIVISIONS) {
    const n = rng.int(20, 25);
    for (let i = 0; i < n; i++) {
      const type = rng.weighted(div.mix);
      const tp = TYPE_PARAMS[type];
      const lengthKm = round(rng.uniform(tp.len[0], tp.len[1]));
      const theta = clamp(tp.theta * DIV_THETA[div.code] * rng.lognormal(0, 0.7), 0.004, 0.42);
      const suspected =
        rng.next() < clamp(0.12 + 1.6 * theta + (type === "TRIBAL" || type === "AGRI" ? 0.15 : 0) - (type === "URBAN" ? 0.1 : 0), 0.03, 0.9);
      feeders.push({
        code: `F-${div.code}-${String(100 + i * 7 + rng.int(0, 6)).padStart(3, "0")}`,
        division: div.code,
        type,
        lengthKm,
        dtCount: Math.round(lengthKm * rng.uniform(1.6, 2.8)),
        consumers: rng.int(tp.cons[0], tp.cons[1]),
        coastal: div.coastal,
        suspected,
        sensitive: (type === "TRIBAL" && theta > 0.18) || (type === "AGRI" && theta > 0.24),
        _techBase: rng.uniform(0.85, 1.18),
        _theta: theta,
        _beta: clamp(rng.lognormal(Math.log(0.022), 0.5), 0.005, 0.08),
        _ce: clamp(tp.ce + rng.normal(0, 0.025), 0.72, 0.995),
        _baseMWh: rng.uniform(tp.mwh[0], tp.mwh[1]),
        _seed: fseed++,
        _vis: rng.uniform(0.1, 0.8),
        _hidden: clamp(rng.normal(0, 0.075), -0.1, 0.2),
      });
    }
  }

  // ---------------- feeder_energy_monthly + 15-min load features
  for (const f of feeders) {
    for (let m = 0; m < MONTHS.length; m++) {
      const moy = monthOfYear(m);
      const cyclone = f.coastal && (m === CYCLONE_MONTH || m === CYCLONE_MONTH + 1);
      const prof = loadProfile(f, m);
      const st = profileStats(prof);
      const inputMWh = st.avg * 24 * 30.4 * (cyclone ? (m === CYCLONE_MONTH ? 0.82 : 0.93) : 1);
      const tech =
        physicsTechLoss(f.lengthKm, f.type, st.avg, st.lf) * f._techBase * (cyclone ? 1.35 : 1) * (1 + rng.normal(0, 0.04));
      const theft = f._theta * theftSeason(moy, f.type) * (1 + rng.normal(0, 0.22));
      const billing = f._beta * (cyclone ? 2.4 : 1) * (1 + rng.normal(0, 0.15));
      const be = clamp(1 - tech - theft - billing - f._hidden + rng.normal(0, 0.02), 0.32, 0.985);
      const billedMWh = inputMWh * be;
      const billedRs = billedMWh * 1000 * AVG_TARIFF[f.type];
      const ce = clamp(f._ce * (cyclone ? 0.9 : 1) * (moy === 3 ? 1.03 : 1) + rng.normal(0, 0.015), 0.6, 1.02);
      months.push({
        feeder: f.code,
        m,
        inputMWh: round(inputMWh, 1),
        billedMWh: round(billedMWh, 1),
        billedRs: Math.round(billedRs),
        collectedRs: Math.round(billedRs * ce),
        lf: round(st.lf, 3),
        nightRatio: round(st.nightRatio, 3),
        eveRatio: round(st.eveRatio, 3),
        peakMW: round(st.peak, 2),
        cyclone,
        _tech: tech,
        _theft: theft,
        _billing: billing,
      });
    }
  }

  // ---------------- consumers (the at-risk population squads can visit)
  let cid = 100000;
  const dtIrr = new Map<string, number>();
  for (const f of feeders) {
    const nC = rng.int(42, 62);
    const fm = months.filter((x) => x.feeder === f.code);
    const night = fm.reduce((s, x) => s + x.nightRatio, 0) / fm.length;
    for (let i = 0; i < nC; i++) {
      const catW: Record<ConsumerCategory, number> =
        f.type === "URBAN"
          ? { DOM: 58, COM: 30, AGR: 0, IND: 8, INST: 4 }
          : f.type === "AGRI"
            ? { DOM: 46, COM: 8, AGR: 40, IND: 4, INST: 2 }
            : f.type === "TRIBAL"
              ? { DOM: 78, COM: 8, AGR: 10, IND: 1, INST: 3 }
              : { DOM: 62, COM: 14, AGR: 16, IND: 5, INST: 3 };
      const category = rng.weighted(catW);
      const sanctionedKW =
        category === "DOM" ? rng.pick([1, 1, 2, 2, 3, 5]) : category === "COM" ? rng.pick([2, 3, 5, 8, 10]) : category === "AGR" ? rng.pick([3, 5, 5, 7.5, 10]) : category === "IND" ? rng.pick([10, 15, 20, 30, 45]) : rng.pick([3, 5, 10]);
      const meter: MeterType = rng.weighted(
        f.type === "URBAN" ? { EM: 15, STATIC: 50, SMART: 35 } : f.type === "TRIBAL" ? { EM: 50, STATIC: 45, SMART: 5 } : { EM: 35, STATIC: 50, SMART: 15 },
      );
      const meterAge = round(meter === "SMART" ? rng.uniform(0.2, 2.5) : meter === "STATIC" ? rng.uniform(1, 9) : rng.uniform(6, 18));
      const dt = `DT-${f.code.slice(2)}-${String(rng.int(1, Math.max(4, Math.round(f.dtCount / 6)))).padStart(2, "0")}`;
      const util = rng.lognormal(0, 0.45); // true connected / sanctioned
      const theta = f._theta;

      // latent behaviour → class logits
      const isDomAgr = category === "DOM" || category === "AGR" ? 1 : 0;
      const lowSupplyArea = f.type === "TRIBAL" || f.type === "AGRI" ? 1 : 0;
      const sharp = rng.uniform(0, 1);
      const logits: Record<IrrClass, number> = {
        HOOK: -1.1 + 4.5 * theta + 0.9 * lowSupplyArea + 0.6 * isDomAgr - 0.9 * (meter === "SMART" ? 1 : 0) - 0.9 * (f.type === "URBAN" ? 1 : 0) + 0.6 * (night - 0.75),
        BYPASS: -0.2 + 2.0 * theta + 0.7 * (meter === "EM" ? 1 : 0) + 0.4 * (category === "COM" || category === "DOM" ? 1 : 0),
        TAMPER: -0.8 + 0.05 * meterAge + 0.8 * (category === "IND" || category === "COM" ? 1 : 0) + 0.4 * (meter === "STATIC" ? 1 : 0),
        UAL: -0.9 + 1.6 * Math.max(0, util - 1.1) + 0.9 * (category === "AGR" || category === "IND" ? 1 : 0),
        MISUSE: -1.5 + 1.3 * (category === "DOM" && (f.type === "URBAN" || f.type === "MIXED") ? 1 : 0) + 0.8 * (category === "DOM" && util > 1.3 ? 1 : 0),
        FSMTR: -2.0 + 0.08 * meterAge + 0.9 * (meter === "EM" ? 1 : 0),
        NOIRR: -1.0 + 1.0 * (meter === "SMART" ? 1 : 0) - 3 * theta + 0.5 * (category === "INST" ? 1 : 0),
      };
      const temp = 1.0;
      const z = IRR_CLASSES.map((k) => logits[k] / temp + rng.normal(0, 1.1));
      const mz = Math.max(...z);
      const ez = z.map((v) => Math.exp(v - mz));
      const sz = ez.reduce((a, b) => a + b, 0);
      let r = rng.next() * sz;
      let cls: IrrClass = "NOIRR";
      for (let k = 0; k < ez.length; k++) {
        r -= ez[k];
        if (r <= 0) {
          cls = IRR_CLASSES[k];
          break;
        }
      }

      // consumption history shaped by the behaviour
      const normalKWh = sanctionedKW * 730 * CAT_LF[category] * Math.min(util, 1.6) * rng.uniform(0.7, 1.15);
      const kwh12: number[] = [];
      const dropStart = rng.int(3, 8);
      const showsSignal = rng.bernoulli(0.6);
      for (let k = 0; k < 12; k++) {
        let v = normalKWh * (1 + rng.normal(0, 0.1)) * (k % 12 >= 4 && k % 12 <= 6 ? 1.12 : 1);
        if (showsSignal && (cls === "BYPASS" || cls === "TAMPER") && k >= dropStart) v *= rng.uniform(0.35, 0.75);
        if (!showsSignal && cls !== "BYPASS" && cls !== "TAMPER" && k >= dropStart && rng.bernoulli(0.25)) v *= rng.uniform(0.4, 0.8);
        if (cls === "HOOK") v *= rng.uniform(0.5, 0.9) * sharp + (1 - sharp) * 0.9;
        if (cls === "FSMTR" && showsSignal && k >= dropStart + 1) v = rng.bernoulli(0.6) ? 0 : v * 0.3;
        if (cls === "MISUSE") v *= 1.25;
        if (cls === "UAL") v *= 1.15;
        if (rng.bernoulli(cls === "HOOK" ? 0.06 : 0.025)) v = 0;
        kwh12.push(Math.max(0, Math.round(v)));
      }
      const prior6 = kwh12.slice(0, 6).reduce((a, b) => a + b, 0);
      const recent6 = kwh12.slice(6).reduce((a, b) => a + b, 0);
      const drop = clamp(1 - recent6 / Math.max(prior6, 1), 0, 1);
      const zeroMonths = kwh12.filter((v) => v < 5).length;
      const avgKWh = Math.round(kwh12.reduce((a, b) => a + b, 0) / 12);
      const provisionalBills = Math.min(12, Math.round(rng.lognormal(0, 0.8) * (meter === "EM" ? 1.5 : 0.6) + (cls === "FSMTR" ? 3 : 0) + (cls === "HOOK" ? 1 : 0)));
      const arrearsMonths = Math.min(24, Math.round(rng.lognormal(0, 0.9) * (1 - f._ce) * 18 + (cls === "HOOK" || cls === "BYPASS" ? 1.5 : 0)));

      // assessment (Electricity Act s.135 theft / s.126 unauthorised use), 12-month back-billing
      const loadFound = cls === "HOOK" ? sanctionedKW * rng.uniform(0.8, 2.2) : sanctionedKW * Math.max(util, 1);
      const yearUnits = (kw: number) => kw * 24 * 365 * CAT_LF[category];
      let assessKWh = 0;
      let assessRs = 0;
      const tariff = TARIFF[category];
      switch (cls) {
        case "HOOK":
        case "BYPASS":
        case "TAMPER":
          assessKWh = Math.max(0, yearUnits(loadFound) - (cls === "HOOK" ? 0 : kwh12.reduce((a, b) => a + b, 0)));
          assessRs = assessKWh * tariff * 2;
          break;
        case "UAL":
          assessKWh = yearUnits(Math.max(0.5, loadFound - sanctionedKW));
          assessRs = assessKWh * tariff * 2;
          break;
        case "MISUSE":
          assessKWh = 0;
          assessRs = kwh12.reduce((a, b) => a + b, 0) * (TARIFF.COM - tariff) * 2;
          break;
        case "FSMTR":
          assessKWh = normalKWh * 4;
          assessRs = assessKWh * tariff;
          break;
        default:
          break;
      }
      const noise = 0.55 * rng.lognormal(0, 0.35); // calibrated to typical OERC assessment orders
      consumers.push({
        id: `C-${cid++}`,
        feeder: f.code,
        division: f.division,
        dt,
        category,
        sanctionedKW,
        meter,
        meterAge,
        kwh12,
        avgKWh,
        drop: round(drop, 3),
        zeroMonths,
        provisionalBills,
        arrearsMonths,
        dtPriorIrr: 0,
        monthsSinceInspected: null,
        _class: cls,
        _assessRs: Math.round(assessRs * noise),
        _assessKWh: Math.round(assessKWh * noise),
      });
    }
  }

  // ---------------- enforcement_inspections: biased towards already-suspected areas
  const feederBy = new Map(feeders.map((f) => [f.code, f]));
  let iid = 1;
  for (const c of consumers) {
    const f = feederBy.get(c.feeder)!;
    const pInspect = clamp(0.22 + (f.suspected ? 0.5 : 0) + (c.provisionalBills > 3 ? 0.1 : 0) - (f.type === "URBAN" ? 0.08 : 0), 0.05, 0.92);
    if (!rng.bernoulli(pInspect)) continue;
    const m = rng.int(0, MONTHS.length - 2);
    // tip-offs carry real information: big irregular users are more likely to be reported
    const informed = c._assessRs > 40000 ? 0.3 : c._class !== "NOIRR" ? 0.12 : 0;
    const source: Inspection["source"] = rng.bernoulli(clamp(0.22 + informed, 0, 0.9))
      ? "TIP_OFF"
      : f.suspected
        ? "PAST_SUSPICION"
        : "ROUTINE";
    inspections.push({
      id: `INSP-${String(iid++).padStart(5, "0")}`,
      consumer: c.id,
      feeder: c.feeder,
      division: c.division,
      m,
      result: c._class,
      assessedRs: c._assessRs,
      assessedKWh: c._assessKWh,
      source,
    });
    c.monthsSinceInspected = MONTHS.length - 1 - m;
    if (c._class !== "NOIRR") dtIrr.set(c.dt, (dtIrr.get(c.dt) ?? 0) + 1);
  }
  // exclude the consumer's own booking so the feature never leaks its label
  const inspected = new Set(inspections.map((x) => x.consumer));
  for (const c of consumers) c.dtPriorIrr = (dtIrr.get(c.dt) ?? 0) - (inspected.has(c.id) && c._class !== "NOIRR" ? 1 : 0);

  return { feeders, months, consumers, inspections };
}

export { CATEGORIES };
