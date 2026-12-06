// Shared domain vocabulary for NIRIKSHA. Safe to import from client and server.

export type FeederType = "URBAN" | "MIXED" | "RURAL" | "AGRI" | "TRIBAL";

export const FEEDER_TYPES: FeederType[] = ["URBAN", "MIXED", "RURAL", "AGRI", "TRIBAL"];

export const FEEDER_TYPE_LABEL: Record<FeederType, string> = {
  URBAN: "Urban",
  MIXED: "Mixed",
  RURAL: "Rural LT",
  AGRI: "Agri / pump",
  TRIBAL: "Tribal LT",
};

export interface Division {
  code: string;
  name: string;
  coastal: boolean;
  /** approximate town centre, used to lay out the 3D grid twin */
  lat: number;
  lng: number;
  /** relative weights for feeder types in this division */
  mix: Record<FeederType, number>;
}

// Pilot DISCOM: southern Odisha. Division names are real places; every feeder,
// DT and consumer identifier in the app is a masked synthetic code.
export const DIVISIONS: Division[] = [
  { code: "BRH", name: "Berhampur City", coastal: true, lat: 19.31, lng: 84.79, mix: { URBAN: 6, MIXED: 3, RURAL: 1, AGRI: 0, TRIBAL: 0 } },
  { code: "CHT", name: "Chhatrapur", coastal: true, lat: 19.36, lng: 84.98, mix: { URBAN: 1, MIXED: 3, RURAL: 3, AGRI: 2, TRIBAL: 0 } },
  { code: "ASK", name: "Aska", coastal: false, lat: 19.61, lng: 84.66, mix: { URBAN: 1, MIXED: 2, RURAL: 3, AGRI: 4, TRIBAL: 0 } },
  { code: "BJN", name: "Bhanjanagar", coastal: false, lat: 19.93, lng: 84.58, mix: { URBAN: 0, MIXED: 2, RURAL: 4, AGRI: 3, TRIBAL: 1 } },
  { code: "DGP", name: "Digapahandi", coastal: true, lat: 19.37, lng: 84.57, mix: { URBAN: 0, MIXED: 2, RURAL: 4, AGRI: 3, TRIBAL: 1 } },
  { code: "RGD", name: "Rayagada", coastal: false, lat: 19.17, lng: 83.42, mix: { URBAN: 1, MIXED: 1, RURAL: 2, AGRI: 1, TRIBAL: 5 } },
  { code: "KPT", name: "Koraput", coastal: false, lat: 18.81, lng: 82.71, mix: { URBAN: 1, MIXED: 1, RURAL: 2, AGRI: 1, TRIBAL: 5 } },
  { code: "JYP", name: "Jeypore", coastal: false, lat: 18.86, lng: 82.57, mix: { URBAN: 1, MIXED: 2, RURAL: 2, AGRI: 2, TRIBAL: 3 } },
];

export const DIVISION_BY_CODE: Record<string, Division> = Object.fromEntries(DIVISIONS.map((d) => [d.code, d]));

/** Irregularity codes, used as-is (never re-mapped or guessed). */
export type IrrClass = "HOOK" | "BYPASS" | "TAMPER" | "UAL" | "MISUSE" | "FSMTR" | "NOIRR";

export const IRR_CLASSES: IrrClass[] = ["HOOK", "BYPASS", "TAMPER", "UAL", "MISUSE", "FSMTR", "NOIRR"];

export const IRR_LABEL: Record<IrrClass, string> = {
  HOOK: "Direct hooking",
  BYPASS: "Meter bypass",
  TAMPER: "Meter tampering",
  UAL: "Unauthorised load",
  MISUSE: "Category misuse",
  FSMTR: "Faulty / stopped meter",
  NOIRR: "No irregularity",
};

export const IRR_COLOR: Record<IrrClass, string> = {
  HOOK: "#e4572e",
  BYPASS: "#f29e4c",
  TAMPER: "#c2410c",
  UAL: "#2563eb",
  MISUSE: "#7c3aed",
  FSMTR: "#0891b2",
  NOIRR: "#64748b",
};

export type ConsumerCategory = "DOM" | "COM" | "AGR" | "IND" | "INST";
export const CATEGORIES: ConsumerCategory[] = ["DOM", "COM", "AGR", "IND", "INST"];
export const CATEGORY_LABEL: Record<ConsumerCategory, string> = {
  DOM: "Domestic",
  COM: "Commercial",
  AGR: "Agricultural",
  IND: "Industrial (LT)",
  INST: "Institutional",
};

export type MeterType = "EM" | "STATIC" | "SMART";
export const METER_LABEL: Record<MeterType, string> = { EM: "Electromechanical", STATIC: "Static", SMART: "Smart" };

/** Months covered by the synthetic S3 extract: Dec 2024 .. Nov 2026 (24 months). */
export const MONTHS: string[] = (() => {
  const out: string[] = [];
  let y = 2024;
  let m = 12;
  for (let i = 0; i < 24; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
})();

export const RDSS_TARGET = { low: 0.12, high: 0.15 };

export const PDF_TARGETS = {
  wapeBaseline: 0.18,
  wapeTarget: 0.12,
  f1Baseline: 0.24,
  f1Target: 0.4,
};

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[m - 1]} ${String(y).slice(2)}`;
}
