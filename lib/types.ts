// API payload types shared by route handlers and client pages.
import type { ConsumerCategory, FeederType, IrrClass, MeterType } from "./domain";

export interface Reason {
  text: string;
  impact: number;
}

export interface ConsumerScore {
  id: string;
  feeder: string;
  division: string;
  dt: string;
  category: ConsumerCategory;
  sanctionedKW: number;
  meter: MeterType;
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

export interface Remedy {
  kind: "TECHNICAL" | "COMMERCIAL" | "BILLING" | "COLLECTION";
  title: string;
  detail: string;
  valueRs: number;
}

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
  gap: number;
  lossMWh: number;
  lossRs: number;
  trend: number[];
  inspections12: number;
  remedies: Remedy[];
}

export interface FeederDetail {
  summary: FeederSummary;
  series: {
    month: string;
    inputMWh: number;
    billedMWh: number;
    be: number;
    ce: number;
    expected: number;
    lo: number;
    hi: number;
    techPct: number;
    cyclone: boolean;
  }[];
  drivers: Reason[];
  baseBE: number;
  predBE: number;
  profile: number[];
  peerProfile: number[];
  profileStats: { avg: number; peak: number; lf: number; llf: number; nightRatio: number; eveRatio: number };
  profileMonth: string;
  /** 15-minute load curve for each of the latest 12 months (12 × 96), for the load terrain */
  profiles12: { month: string; values: number[] }[];
  topCandidates: ConsumerScore[];
}

export type PackStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface FieldResult {
  id: string;
  planId: string;
  packId: string;
  consumer: string;
  feeder: string;
  division: string;
  predicted: IrrClass;
  expectedRs: number;
  result: IrrClass;
  assessedRs: number;
  officer: string;
  recordedAt: string;
  simulated: boolean;
  mode: "EXPLOIT" | "EXPLORE";
}

export interface PackItem {
  score: ConsumerScore;
  removed: boolean;
  result?: FieldResult;
}

export interface Pack {
  id: string;
  team: number;
  feeder: string;
  division: string;
  type: FeederType;
  mode: "EXPLOIT" | "EXPLORE";
  police: boolean;
  items: PackItem[];
  expectedRs: number;
  rangeRs: [number, number];
  expectedKWh: number;
  status: PackStatus;
  officer?: string;
  note?: string;
  decidedAt?: string;
  why: string;
}

export interface RaidPlan {
  id: string;
  createdAt: string;
  date: string;
  division: string;
  teams: number;
  visitsPerTeam: number;
  exploreShare: number;
  objective: "RS" | "KWH";
  modelVersion: number;
  packs: Pack[];
  /** set when the planner could not fill every team */
  note?: string;
}

export interface AuditEntry {
  at: string;
  officer: string;
  action: string;
  target: string;
  note?: string;
}

export interface ModelHistoryEntry {
  version: number;
  trainedAt: string;
  wape: number;
  macroF1: number;
  perHundred: number;
  inspections: number;
  fieldResults: number;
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

export interface ModelsPayload {
  status: "ready" | "training";
  version: number;
  trainedAt: string;
  metrics: ValidationReport;
  history: ModelHistoryEntry[];
  pendingResults: number;
  conformal: Record<FeederType, number>;
}

export interface Overview {
  kpi: {
    atc: number;
    atcPrev: number;
    be: number;
    bePrev: number;
    ce: number;
    cePrev: number;
    inputMU: number;
    lossRs: number;
    lossMU: number;
    feeders: number;
    techPct: number;
    commercialPct: number;
    collectionPct: number;
  };
  monthly: { month: string; atc: number; be: number; ce: number; inputMU: number }[];
  divisions: { code: string; name: string; atc: number; be: number; ce: number; lossRs: number; feeders: number; worst: string }[];
  worst: FeederSummary[];
  anomalies: FeederSummary[];
  model: { version: number; wape: number; wapeBaseline: number; f1: number; f1Baseline: number; perHundredModel: number; perHundredToday: number };
  plan: { id: string; date: string; packs: number; approved: number; expectedRs: number } | null;
  field: { results: number; assessedRs: number; hitRate: number };
}

export interface EnergyAuditRow {
  key: string;
  name: string;
  division?: string;
  type?: FeederType;
  inputMU: number;
  billedMU: number;
  tdLoss: number;
  billedCr: number;
  collectedCr: number;
  ce: number;
  atc: number;
  band: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
}

export interface EnergyAudit {
  quarter: string;
  quarters: string[];
  months: string[];
  discom: EnergyAuditRow;
  divisions: EnergyAuditRow[];
  feeders: EnergyAuditRow[];
  generatedAt: string;
}
