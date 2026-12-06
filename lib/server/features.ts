// Feature engineering for both model families. Every feature is computable from the
// masked S3/S1 extracts at prediction time; nothing uses a feeder's own billed energy
// for the month being predicted.

import { CATEGORIES, FEEDER_TYPES, type FeederType, METER_LABEL, CATEGORY_LABEL, FEEDER_TYPE_LABEL } from "../domain";
import type { Consumer, Dataset, Feeder, FeederMonth } from "./data";
import { monthOfYear, physicsTechLoss } from "./data";

// ---------------------------------------------------------------- feeder / month

export const FEEDER_FEATURES = [
  "logInput",
  "lengthKm",
  "consPerKm",
  "lf",
  "nightRatio",
  "eveRatio",
  "physTech",
  "moySin",
  "moyCos",
  "cyclone",
  "coastal",
  ...FEEDER_TYPES.map((t) => `type_${t}`),
  "nbrDivBE",
  "nbrTypeBE",
] as const;

export interface NeighbourIndex {
  /** division|m -> [sumBilled, sumInput, per-feeder map] */
  div: Map<string, { b: number; i: number }>;
  type: Map<string, { b: number; i: number }>;
}

export function buildNeighbourIndex(rows: FeederMonth[], feederBy: Map<string, Feeder>): NeighbourIndex {
  const div = new Map<string, { b: number; i: number }>();
  const type = new Map<string, { b: number; i: number }>();
  for (const r of rows) {
    const f = feederBy.get(r.feeder)!;
    const k1 = `${f.division}|${r.m}`;
    const k2 = `${f.type}|${r.m}`;
    const a = div.get(k1) ?? { b: 0, i: 0 };
    a.b += r.billedMWh;
    a.i += r.inputMWh;
    div.set(k1, a);
    const c = type.get(k2) ?? { b: 0, i: 0 };
    c.b += r.billedMWh;
    c.i += r.inputMWh;
    type.set(k2, c);
  }
  return { div, type };
}

function nbr(idx: Map<string, { b: number; i: number }>, key: string, self?: FeederMonth): number {
  const a = idx.get(key);
  if (!a) return 0.8;
  let b = a.b;
  let i = a.i;
  if (self) {
    b -= self.billedMWh;
    i -= self.inputMWh;
  }
  return i > 1 ? b / i : 0.8;
}

export function feederRow(r: FeederMonth, f: Feeder, nb: NeighbourIndex, selfInIndex: boolean): number[] {
  const moy = monthOfYear(r.m);
  const avgMW = r.inputMWh / (24 * 30.4);
  return [
    Math.log(r.inputMWh),
    f.lengthKm,
    f.consumers / f.lengthKm,
    r.lf,
    r.nightRatio,
    r.eveRatio,
    physicsTechLoss(f.lengthKm, f.type, avgMW, r.lf),
    Math.sin((2 * Math.PI * moy) / 12),
    Math.cos((2 * Math.PI * moy) / 12),
    r.cyclone ? 1 : 0,
    f.coastal ? 1 : 0,
    ...FEEDER_TYPES.map((t) => (f.type === t ? 1 : 0)),
    nbr(nb.div, `${f.division}|${r.m}`, selfInIndex ? r : undefined),
    nbr(nb.type, `${f.type}|${r.m}`, selfInIndex ? r : undefined),
  ];
}

export function describeFeederFeature(name: string, v: number): string {
  switch (name) {
    case "logInput":
      return `Input energy ${Math.round(Math.exp(v)).toLocaleString("en-IN")} MWh`;
    case "lengthKm":
      return `LT/11 kV network ${v.toFixed(0)} km long`;
    case "consPerKm":
      return `${v.toFixed(0)} consumers per km`;
    case "lf":
      return `Load factor ${v.toFixed(2)} (from 15-min curve)`;
    case "nightRatio":
      return `Night load ${v.toFixed(2)}× daily average`;
    case "eveRatio":
      return `Evening peak ${v.toFixed(2)}× midday load`;
    case "physTech":
      return `Physics technical loss ${(v * 100).toFixed(1)}%`;
    case "moySin":
    case "moyCos":
      return "Season of year";
    case "cyclone":
      return v ? "Cyclone-affected month" : "No cyclone disruption";
    case "coastal":
      return v ? "Coastal division" : "Inland division";
    case "nbrDivBE":
      return `Neighbouring feeders bill ${(v * 100).toFixed(1)}%`;
    case "nbrTypeBE":
      return `Similar feeders bill ${(v * 100).toFixed(1)}%`;
    default:
      if (name.startsWith("type_")) {
        const t = name.slice(5) as FeederType;
        return v ? `${FEEDER_TYPE_LABEL[t]} feeder` : `Not a ${FEEDER_TYPE_LABEL[t].toLowerCase()} feeder`;
      }
      return name;
  }
}

// ---------------------------------------------------------------- consumer / inspection

export const CONSUMER_FEATURES = [
  ...CATEGORIES.map((c) => `cat_${c}`),
  "logKW",
  "meter_EM",
  "meter_STATIC",
  "meter_SMART",
  "meterAge",
  "logKWh",
  "util",
  "drop",
  "zeroMonths",
  "provisionalBills",
  "arrearsMonths",
  "dtPriorIrr",
  ...FEEDER_TYPES.map((t) => `ftype_${t}`),
  "feederBE",
  "feederNight",
  "feederLen",
] as const;

export interface FeederContext {
  be: number;
  night: number;
}

export function feederContext(ds: Dataset): Map<string, FeederContext> {
  const out = new Map<string, FeederContext>();
  const acc = new Map<string, { b: number; i: number; n: number; c: number }>();
  for (const r of ds.months) {
    const a = acc.get(r.feeder) ?? { b: 0, i: 0, n: 0, c: 0 };
    a.b += r.billedMWh;
    a.i += r.inputMWh;
    a.n += r.nightRatio;
    a.c++;
    acc.set(r.feeder, a);
  }
  for (const [k, a] of acc) out.set(k, { be: a.b / a.i, night: a.n / a.c });
  return out;
}

const CAT_NORM: Record<string, number> = { DOM: 0.16, COM: 0.27, AGR: 0.22, IND: 0.36, INST: 0.2 };

export function consumerRow(c: Consumer, f: Feeder, ctx: FeederContext): number[] {
  return [
    ...CATEGORIES.map((k) => (c.category === k ? 1 : 0)),
    Math.log(c.sanctionedKW),
    c.meter === "EM" ? 1 : 0,
    c.meter === "STATIC" ? 1 : 0,
    c.meter === "SMART" ? 1 : 0,
    c.meterAge,
    Math.log1p(c.avgKWh),
    c.avgKWh / (c.sanctionedKW * 730 * CAT_NORM[c.category]),
    c.drop,
    c.zeroMonths,
    c.provisionalBills,
    c.arrearsMonths,
    c.dtPriorIrr,
    ...FEEDER_TYPES.map((t) => (f.type === t ? 1 : 0)),
    ctx.be,
    ctx.night,
    f.lengthKm,
  ];
}

export function describeConsumerFeature(name: string, v: number, c: Consumer): string | null {
  switch (name) {
    case "logKW":
      return `Sanctioned load ${c.sanctionedKW} kW`;
    case "meter_EM":
      return v ? "Electromechanical meter (easy to tamper)" : null;
    case "meter_STATIC":
      return v ? "Static meter" : null;
    case "meter_SMART":
      return v ? "Smart meter installed" : "No smart meter";
    case "meterAge":
      return `Meter ${v.toFixed(0)} years old`;
    case "logKWh":
      return `Average ${c.avgKWh.toLocaleString("en-IN")} kWh/month`;
    case "util":
      return `Uses ${(v * 100).toFixed(0)}% of the norm for ${c.sanctionedKW} kW`;
    case "drop":
      return v > 0.05 ? `Consumption fell ${(v * 100).toFixed(0)}% vs previous 6 months` : "Stable consumption";
    case "zeroMonths":
      return v ? `${v} month${v > 1 ? "s" : ""} with near-zero reading` : "No zero readings";
    case "provisionalBills":
      return v ? `${v} provisional/average bill${v > 1 ? "s" : ""} in 12 months` : "Meter read every month";
    case "arrearsMonths":
      return v ? `${v} month${v > 1 ? "s" : ""} in arrears` : "No arrears";
    case "dtPriorIrr":
      return v ? `${v} irregularit${v > 1 ? "ies" : "y"} booked earlier on the same DT` : "No past bookings on this DT";
    case "feederBE":
      return `Feeder bills only ${(v * 100).toFixed(1)}% of input`;
    case "feederNight":
      return `Feeder night load ${v.toFixed(2)}× average (hooking signature)`;
    case "feederLen":
      return `Long feeder (${v.toFixed(0)} km)`;
    default:
      if (name.startsWith("cat_")) return v ? `${CATEGORY_LABEL[name.slice(4) as keyof typeof CATEGORY_LABEL]} connection` : null;
      if (name.startsWith("ftype_")) return v ? `${FEEDER_TYPE_LABEL[name.slice(6) as FeederType]} feeder area` : null;
      return null;
  }
}

export { METER_LABEL };
