// Process-wide state: dataset, trained models, raid plans, officer decisions and
// field results. Officer actions persist to .niriksha/state.json so a restart keeps
// the feedback loop (field results are re-applied and the models retrained).

import fs from "node:fs";
import path from "node:path";
import { DIVISION_BY_CODE, DIVISIONS, IRR_CLASSES, type IrrClass, MONTHS } from "../domain";
import type {
  AuditEntry,
  EnergyAudit,
  EnergyAuditRow,
  FieldResult,
  ModelHistoryEntry,
  Overview,
  Pack,
  RaidPlan,
} from "../types";
import { type Dataset, type Inspection, generateDataset } from "./data";
import {
  type ConsumerScore,
  type FeederSummary,
  type Models,
  candidatePool,
  feederSummaries,
  latestWindow,
  scoreConsumer,
  trainAll,
} from "./engine";

interface State {
  ds: Dataset;
  models: Models;
  status: "ready" | "training";
  history: ModelHistoryEntry[];
  plans: RaidPlan[];
  audit: AuditEntry[];
  results: FieldResult[];
  /** results recorded since the last retrain */
  pending: number;
  scores?: ConsumerScore[];
  feeders?: FeederSummary[];
}

const STATE_DIR = path.join(process.cwd(), ".niriksha");
const STATE_FILE = path.join(STATE_DIR, "state.json");

export interface TrainingStatus {
  phase: "boot" | "retrain" | "idle" | "error";
  pct: number;
  step: string;
  startedAt?: string;
  error?: string;
}

const g = globalThis as unknown as { __niriksha?: Promise<State>; __nirikshaProgress?: TrainingStatus; __nirikshaVersion?: number };

/** Bump when the in-memory State shape changes, so a hot-reloaded dev server rebuilds it. */
const STORE_VERSION = 3;

function log(s: string) {
  console.log(`[niriksha] ${s}`);
}

function setProgress(phase: TrainingStatus["phase"], pct: number, step: string) {
  const prev = g.__nirikshaProgress;
  g.__nirikshaProgress = {
    phase,
    pct,
    step,
    startedAt: prev && prev.phase === phase ? prev.startedAt : new Date().toISOString(),
  };
}

/** Training progress, readable without waiting for the models (the boot overlay polls it). */
export function trainingStatus(): TrainingStatus {
  return g.__nirikshaProgress ?? { phase: "boot", pct: 0, step: "Starting" };
}

function historyEntry(st: { ds: Dataset; models: Models; results: FieldResult[] }): ModelHistoryEntry {
  const m = st.models.metrics;
  return {
    version: st.models.version,
    trainedAt: st.models.trainedAt,
    wape: m.be.wapeModel,
    macroF1: m.cls.macroF1Model,
    perHundred: m.field.perHundredModel,
    inspections: st.ds.inspections.length,
    fieldResults: st.results.length,
  };
}

function applyResults(ds: Dataset, results: FieldResult[]) {
  const have = new Set(ds.inspections.map((i) => i.id));
  const cm = new Map(ds.consumers.map((c) => [c.id, c]));
  for (const r of results) {
    const id = `FIELD-${r.id}`;
    if (have.has(id)) continue;
    const insp: Inspection = {
      id,
      consumer: r.consumer,
      feeder: r.feeder,
      division: r.division,
      m: MONTHS.length - 1,
      result: r.result,
      assessedRs: r.assessedRs,
      assessedKWh: 0,
      source: "ROUTINE",
    };
    ds.inspections.push(insp);
    const c = cm.get(r.consumer);
    if (c) c.monthsSinceInspected = 0;
  }
}

function persist(st: State) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({ plans: st.plans, audit: st.audit, results: st.results, history: st.history, pending: st.pending }, null, 1),
    );
  } catch (e) {
    log(`could not persist state: ${(e as Error).message}`);
  }
}

async function boot(): Promise<State> {
  const t0 = Date.now();
  setProgress("boot", 0.01, "Generating the masked synthetic dataset");
  await new Promise((r) => setImmediate(r));
  const ds = generateDataset();
  let saved: Partial<State> = {};
  try {
    if (fs.existsSync(STATE_FILE)) saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    saved = {};
  }
  const results = saved.results ?? [];
  const pending = saved.pending ?? 0;
  // results already folded into a trained version are re-applied before training;
  // pending ones stay out until the officer retrains.
  applyResults(ds, results.slice(pending)); // newest first: the first `pending` are not trained on yet
  const history = saved.history ?? [];
  const version = history.length ? history[history.length - 1].version : 1;
  const models = await trainAll(ds, version, log, (pct, step) => setProgress("boot", 0.05 + pct * 0.95, step));
  for (const r of results.slice(0, pending)) {
    const c = ds.consumers.find((x) => x.id === r.consumer);
    if (c) c.monthsSinceInspected = 0;
  }
  const st: State = {
    ds,
    models,
    status: "ready",
    history: history.length ? history : [],
    plans: saved.plans ?? [],
    audit: saved.audit ?? [],
    results,
    pending,
  };
  if (!st.history.length) st.history.push(historyEntry(st));
  log(`ready in ${Date.now() - t0}ms (model v${models.version})`);
  setProgress("idle", 1, "Ready");
  return st;
}

export function getState(): Promise<State> {
  if (g.__nirikshaVersion !== STORE_VERSION) {
    g.__niriksha = undefined;
    g.__nirikshaProgress = undefined;
    g.__nirikshaVersion = STORE_VERSION;
  }
  if (!g.__niriksha) {
    setProgress("boot", 0, "Starting");
    g.__niriksha = boot().catch((e) => {
      g.__niriksha = undefined;
      g.__nirikshaProgress = { phase: "error", pct: 0, step: "Training failed", error: (e as Error).message };
      throw e;
    });
  }
  return g.__niriksha;
}

// ------------------------------------------------------------------ cached views

export function allScores(st: State): ConsumerScore[] {
  if (!st.scores) {
    const fm = new Map(st.ds.feeders.map((f) => [f.code, f]));
    const recorded = new Set(st.results.map((r) => r.consumer));
    st.scores = candidatePool(st.ds)
      .filter((c) => !recorded.has(c.id))
      .map((c) => scoreConsumer(st.models, st.ds, c, fm))
      .sort((a, b) => b.expectedRs - a.expectedRs);
  }
  return st.scores;
}

export function allFeeders(st: State): FeederSummary[] {
  if (!st.feeders) st.feeders = feederSummaries(st.ds, st.models);
  return st.feeders;
}

function invalidate(st: State) {
  st.scores = undefined;
  st.feeders = undefined;
}

function audit(st: State, officer: string, action: string, target: string, note?: string) {
  st.audit.unshift({ at: new Date().toISOString(), officer, action, target, note });
  if (st.audit.length > 500) st.audit.length = 500;
}

// ------------------------------------------------------------------ raid planner

export interface PlanRequest {
  date: string;
  division: string; // division code or "ALL"
  teams: number;
  visitsPerTeam: number;
  exploreShare: number;
  objective: "RS" | "KWH";
  officer: string;
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

export function createPlan(st: State, req: PlanRequest): RaidPlan {
  if (!req.officer?.trim()) throw new Error("Officer name is required to generate a plan");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.date ?? "") || Number.isNaN(Date.parse(req.date))) throw new Error("A valid date (YYYY-MM-DD) is required");
  const division = req.division ?? "ALL";
  if (division !== "ALL" && !DIVISION_BY_CODE[division]) throw new Error(`Unknown division ${division}`);
  const objective = req.objective === "KWH" ? "KWH" : "RS";
  const teams = Math.max(1, Math.min(30, Math.round(num(req.teams, 6))));
  const visits = Math.max(3, Math.min(20, Math.round(num(req.visitsPerTeam, 8))));
  const share = Math.max(0, Math.min(0.5, num(req.exploreShare, 0.1)));
  req = { ...req, division, objective, officer: req.officer.trim() };
  const value = (s: ConsumerScore) => (req.objective === "KWH" ? s.expectedKWh : s.expectedRs);
  const busy = new Set<string>();
  for (const p of st.plans) {
    if (p.date !== req.date) continue;
    for (const pk of p.packs) if (pk.status !== "REJECTED") for (const it of pk.items) busy.add(it.score.id);
  }
  const pool = allScores(st).filter((s) => (req.division === "ALL" || s.division === req.division) && !busy.has(s.id));
  const fm = new Map(st.ds.feeders.map((f) => [f.code, f]));
  const feeders = allFeeders(st);
  const fsum = new Map(feeders.map((f) => [f.code, f]));

  const byFeeder = new Map<string, ConsumerScore[]>();
  for (const s of pool) {
    const a = byFeeder.get(s.feeder) ?? [];
    a.push(s);
    byFeeder.set(s.feeder, a);
  }
  type Area = { feeder: string; items: ConsumerScore[]; v: number; ucb: number };
  const areas: Area[] = [];
  for (const [feeder, list] of byFeeder) {
    const items = list.sort((a, b) => value(b) - value(a)).slice(0, visits);
    if (items.length < Math.min(3, visits)) continue;
    const v = items.reduce((s, x) => s + value(x), 0);
    const ucb = items.reduce((s, x) => s + (req.objective === "KWH" ? x.expectedKWh * 1.6 : x.rangeRs[1]), 0);
    areas.push({ feeder, items, v, ucb });
  }
  if (!areas.length) throw new Error("No open areas left for this division and date: every candidate is already in a plan");
  // one squad alone always exploits; exploration needs at least two teams
  const exploreTeams = share > 0 && teams >= 2 ? Math.max(1, Math.round(teams * share)) : 0;
  const exploitTeams = teams - exploreTeams;
  const ranked = areas.slice().sort((a, b) => b.v - a.v);
  const exploit = ranked.slice(0, exploitTeams);
  const used = new Set(exploit.map((a) => a.feeder));
  // explore: areas the historical record under-covers (not suspected, few recent visits),
  // ranked by optimistic value so the records stop leaning towards old suspicion
  const exploreCands = areas
    .filter((a) => !used.has(a.feeder))
    .map((a) => {
      const f = fsum.get(a.feeder)!;
      const coverage = f.inspections12 / Math.max(1, f.consumers / 1000);
      return { a, key: a.ucb / (1 + coverage) / (f.suspected ? 3 : 1) };
    })
    .sort((x, y) => y.key - x.key);
  // rotate deterministically by date so exploration covers different areas each day
  const rot = req.date.split("-").reduce((s, v) => s + Number(v), 0) % Math.max(1, Math.min(6, exploreCands.length));
  const explore = exploreCands.slice(rot, rot + exploreTeams).map((x) => x.a);
  for (const x of exploreCands) {
    if (explore.length >= exploreTeams) break;
    if (!explore.includes(x.a)) explore.push(x.a);
  }
  explore.forEach((a) => used.add(a.feeder));
  // too few under-covered areas: give the spare squads the next-best areas instead
  for (const a of ranked) {
    if (exploit.length + explore.length >= teams) break;
    if (!used.has(a.feeder)) {
      exploit.push(a);
      used.add(a.feeder);
    }
  }

  const seq = st.plans.reduce((m, p) => Math.max(m, Number(p.id.split("-").pop()) || 0), 0) + 1;
  const id = `RP-${req.date.replace(/-/g, "")}-${req.division}-${seq.toString().padStart(3, "0")}`;
  const mk = (a: Area, team: number, mode: Pack["mode"]): Pack => {
    const f = fm.get(a.feeder)!;
    const s = fsum.get(a.feeder)!;
    const items = a.items.slice().sort((x, y) => x.dt.localeCompare(y.dt) || y.expectedRs - x.expectedRs);
    const why =
      mode === "EXPLORE"
        ? `Exploration: only ${s.inspections12} inspections here in 12 months${f.suspected ? "" : " and never on the suspicion list"}. Upper-range value ₹${Math.round(a.ucb / 1000)}k.`
        : `Top expected value in ${DIVISION_BY_CODE[f.division].name}: feeder bills ${(s.be * 100).toFixed(1)}% of input${s.gap < -0.03 ? `, ${(Math.abs(s.gap) * 100).toFixed(1)} pp below what physics and peers predict` : ""}.`;
    return {
      id: `${id}-T${String(team).padStart(2, "0")}`,
      team,
      feeder: a.feeder,
      division: f.division,
      type: f.type,
      mode,
      police: f.sensitive,
      items: items.map((score) => ({ score, removed: false })),
      expectedRs: items.reduce((t, x) => t + x.expectedRs, 0),
      rangeRs: [items.reduce((t, x) => t + x.rangeRs[0], 0), items.reduce((t, x) => t + x.rangeRs[1], 0)],
      expectedKWh: items.reduce((t, x) => t + x.expectedKWh, 0),
      status: "PENDING",
      why,
    };
  };
  const packs = [...exploit.map((a, i) => mk(a, i + 1, "EXPLOIT")), ...explore.map((a, i) => mk(a, exploit.length + i + 1, "EXPLORE"))];
  const plan: RaidPlan = {
    id,
    createdAt: new Date().toISOString(),
    date: req.date,
    division: req.division,
    teams,
    visitsPerTeam: visits,
    exploreShare: share,
    objective: req.objective,
    modelVersion: st.models.version,
    packs,
    note:
      packs.length < teams
        ? `Only ${packs.length} feeder area${packs.length === 1 ? "" : "s"} had at least ${Math.min(3, visits)} open visits, so ${teams - packs.length} squad${teams - packs.length === 1 ? "" : "s"} stay${teams - packs.length === 1 ? "s" : ""} unassigned.`
        : undefined,
  };
  st.plans.unshift(plan);
  if (st.plans.length > 40) st.plans.length = 40;
  audit(st, req.officer, "PLAN_GENERATED", id, `${packs.length} packs, ${req.division}, explore ${Math.round(share * 100)}%`);
  persist(st);
  return plan;
}

export interface DecisionRequest {
  packId: string;
  action: "APPROVE" | "REJECT" | "RESET" | "TOGGLE_ITEM";
  officer: string;
  note?: string;
  consumerId?: string;
}

export function decide(st: State, planId: string, req: DecisionRequest): RaidPlan {
  const plan = st.plans.find((p) => p.id === planId);
  if (!plan) throw new Error("Plan not found");
  const pack = plan.packs.find((p) => p.id === req.packId);
  if (!pack) throw new Error("Pack not found");
  if (!req.officer?.trim()) throw new Error("Officer name is required for every decision");
  req = { ...req, officer: req.officer.trim(), note: req.note?.trim() || undefined };
  const recalc = () => {
    const live = pack.items.filter((i) => !i.removed);
    pack.expectedRs = live.reduce((t, x) => t + x.score.expectedRs, 0);
    pack.rangeRs = [live.reduce((t, x) => t + x.score.rangeRs[0], 0), live.reduce((t, x) => t + x.score.rangeRs[1], 0)];
    pack.expectedKWh = live.reduce((t, x) => t + x.score.expectedKWh, 0);
  };
  switch (req.action) {
    case "APPROVE":
    case "REJECT":
      if (pack.status !== "PENDING") throw new Error(`Pack already ${pack.status.toLowerCase()}; re-open it first`);
      if (req.action === "REJECT" && !req.note) throw new Error("A reason is required to reject a pack");
      if (req.action === "APPROVE" && !pack.items.some((i) => !i.removed)) throw new Error("Cannot approve a pack with no visits; restore one or reject it");
      pack.status = req.action === "APPROVE" ? "APPROVED" : "REJECTED";
      pack.officer = req.officer;
      pack.note = req.note;
      pack.decidedAt = new Date().toISOString();
      audit(st, req.officer, req.action === "APPROVE" ? "PACK_APPROVED" : "PACK_REJECTED", pack.id, req.note);
      break;
    case "RESET":
      if (pack.items.some((i) => i.result)) throw new Error("Pack already has field results");
      pack.status = "PENDING";
      pack.officer = undefined;
      pack.note = undefined;
      pack.decidedAt = undefined;
      audit(st, req.officer, "PACK_REOPENED", pack.id, req.note);
      break;
    case "TOGGLE_ITEM": {
      if (pack.status !== "PENDING") throw new Error("Re-open the pack before changing its visits");
      const it = pack.items.find((i) => i.score.id === req.consumerId);
      if (!it) throw new Error("Visit not found");
      if (!it.removed && pack.items.filter((i) => !i.removed).length <= 1) throw new Error("Cannot drop the last visit; reject the pack instead");
      it.removed = !it.removed;
      recalc();
      audit(st, req.officer, it.removed ? "VISIT_OVERRIDDEN" : "VISIT_RESTORED", `${pack.id}/${it.score.id}`, req.note);
      break;
    }
    default:
      throw new Error("Unknown action: use APPROVE, REJECT, RESET or TOGGLE_ITEM");
  }
  persist(st);
  return plan;
}

export interface ResultRequest {
  planId: string;
  packId: string;
  consumerId?: string;
  result?: IrrClass;
  assessedRs?: number;
  officer: string;
  simulate?: boolean;
}

/** Record field outcomes. With simulate=true, every open visit in the pack is filled from the synthetic ground truth. */
export function recordResults(st: State, req: ResultRequest): FieldResult[] {
  const plan = st.plans.find((p) => p.id === req.planId);
  const pack = plan?.packs.find((p) => p.id === req.packId);
  if (!plan || !pack) throw new Error("Pack not found");
  if (pack.status !== "APPROVED") throw new Error("Only approved packs can be visited");
  if (!req.officer?.trim()) throw new Error("Officer name is required");
  if (!req.simulate) {
    if (!req.consumerId) throw new Error("consumerId is required (or pass simulate: true)");
    if (!req.result || !IRR_CLASSES.includes(req.result)) throw new Error(`result is required: one of ${IRR_CLASSES.join(", ")}`);
    if (req.result !== "NOIRR") {
      const v = Number(req.assessedRs);
      if (req.assessedRs === undefined || req.assessedRs === null || !Number.isFinite(v) || v < 0) throw new Error("assessedRs is required: a ₹ amount of 0 or more");
      if (v > 5e7) throw new Error("assessedRs looks wrong: more than ₹5 crore for one visit");
    }
  }
  const cm = new Map(st.ds.consumers.map((c) => [c.id, c]));
  const out: FieldResult[] = [];
  const targets = pack.items.filter((i) => !i.removed && !i.result && (req.simulate || i.score.id === req.consumerId));
  if (!targets.length) throw new Error("No open visit to record");
  for (const it of targets) {
    const c = cm.get(it.score.id)!;
    const result: IrrClass = req.simulate ? c._class : (req.result as IrrClass);
    if (!IRR_CLASSES.includes(result)) throw new Error("Unknown irregularity code");
    const assessedRs = req.simulate ? c._assessRs : Math.max(0, Math.round(Number(req.assessedRs) || 0));
    const r: FieldResult = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      planId: plan.id,
      packId: pack.id,
      consumer: c.id,
      feeder: c.feeder,
      division: c.division,
      predicted: it.score.topClass,
      expectedRs: it.score.expectedRs,
      result,
      assessedRs: result === "NOIRR" ? 0 : assessedRs,
      officer: req.officer.trim(),
      recordedAt: new Date().toISOString(),
      simulated: !!req.simulate,
      mode: pack.mode,
    };
    it.result = r;
    c.monthsSinceInspected = 0;
    st.results.unshift(r);
    st.pending++;
    out.push(r);
  }
  st.scores = st.scores?.filter((s) => !out.some((r) => r.consumer === s.id));
  audit(st, req.officer, req.simulate ? "FIELD_RESULTS_SIMULATED" : "FIELD_RESULT", pack.id, `${out.length} visit(s), ₹${out.reduce((s, r) => s + r.assessedRs, 0).toLocaleString("en-IN")}`);
  persist(st);
  return out;
}

export async function retrain(officer: string): Promise<void> {
  const st = await getState();
  if (st.status === "training") throw new Error("Already training");
  if (!officer?.trim()) throw new Error("Officer name is required to retrain");
  st.status = "training";
  setProgress("retrain", 0.01, "Folding field results into the training data");
  audit(st, officer, "RETRAIN_STARTED", `v${st.models.version + 1}`, `${st.pending} new field results`);
  // yield so the request that triggered it can return first
  await new Promise((r) => setTimeout(r, 50));
  // results recorded while training runs stay pending for the next version
  const snapshot = st.results.length;
  try {
    applyResults(st.ds, st.results);
    st.models = await trainAll(st.ds, st.models.version + 1, log, (pct, step) => setProgress("retrain", pct, step));
    st.pending = Math.max(0, st.results.length - snapshot);
    invalidate(st);
    st.history.push(historyEntry(st));
    audit(st, officer, "RETRAIN_DONE", `v${st.models.version}`);
    setProgress("idle", 1, "Ready");
  } catch (e) {
    g.__nirikshaProgress = { phase: "error", pct: 0, step: "Retrain failed", error: (e as Error).message };
    audit(st, officer, "RETRAIN_FAILED", `v${st.models.version + 1}`, (e as Error).message);
    throw e;
  } finally {
    st.status = "ready";
    persist(st);
  }
}

// ------------------------------------------------------------------ overview + energy audit

export function overview(st: State): Overview {
  const ds = st.ds;
  const feeders = allFeeders(st);
  const agg = (ms: number[]) => {
    const set = new Set(ms);
    let i = 0, b = 0, br = 0, c = 0;
    for (const r of ds.months) if (set.has(r.m)) {
      i += r.inputMWh;
      b += r.billedMWh;
      br += r.billedRs;
      c += r.collectedRs;
    }
    return { i, b, br, c, be: b / i, ce: c / br, atc: 1 - (b / i) * (c / br) };
  };
  const win = latestWindow();
  const cur = agg(win);
  const prev = agg(win.map((m) => m - 12));
  const monthly = MONTHS.map((month, m) => {
    const a = agg([m]);
    return { month, atc: a.atc, be: a.be, ce: a.ce, inputMU: a.i / 1000 };
  });
  const totalInput = feeders.reduce((s, f) => s + f.inputMWh, 0);
  const divisions = DIVISIONS.map((d) => {
    const fs = feeders.filter((f) => f.division === d.code);
    const i = fs.reduce((s, f) => s + f.inputMWh, 0);
    const b = fs.reduce((s, f) => s + f.billedMWh, 0);
    // collection efficiency is a ₹ ratio: collected ₹ over billed ₹
    const ceW = fs.reduce((s, f) => s + f.collectedRs, 0) / Math.max(1, fs.reduce((s, f) => s + f.billedRs, 0));
    const worst = fs.slice().sort((a, z) => z.atc - a.atc)[0];
    return { code: d.code, name: d.name, atc: 1 - (b / i) * ceW, be: b / i, ce: ceW, lossRs: fs.reduce((s, f) => s + f.lossRs, 0), feeders: fs.length, worst: worst?.code ?? "" };
  }).sort((a, b) => b.atc - a.atc);
  const plan = st.plans[0];
  const hits = st.results.filter((r) => r.result !== "NOIRR").length;
  return {
    kpi: {
      atc: cur.atc,
      atcPrev: prev.atc,
      be: cur.be,
      bePrev: prev.be,
      ce: cur.ce,
      cePrev: prev.ce,
      inputMU: cur.i / 1000,
      lossRs: feeders.reduce((s, f) => s + f.lossRs, 0),
      lossMU: (cur.i - cur.b) / 1000,
      feeders: feeders.length,
      techPct: feeders.reduce((s, f) => s + f.techPct * f.inputMWh, 0) / totalInput,
      commercialPct: feeders.reduce((s, f) => s + f.commercialPct * f.inputMWh, 0) / totalInput,
      collectionPct: feeders.reduce((s, f) => s + f.collectionPct * f.inputMWh, 0) / totalInput,
    },
    monthly,
    divisions,
    worst: feeders.slice().sort((a, b) => b.lossRs - a.lossRs).slice(0, 8),
    anomalies: feeders.filter((f) => f.be < f.expectedRange[0]).sort((a, b) => a.gap - b.gap).slice(0, 6),
    model: {
      version: st.models.version,
      wape: st.models.metrics.be.wapeModel,
      wapeBaseline: st.models.metrics.be.wapeBaseline,
      f1: st.models.metrics.cls.macroF1Model,
      f1Baseline: st.models.metrics.cls.macroF1Baseline,
      perHundredModel: st.models.metrics.field.perHundredModel,
      perHundredToday: st.models.metrics.field.perHundredToday,
    },
    plan: plan
      ? { id: plan.id, date: plan.date, packs: plan.packs.length, approved: plan.packs.filter((p) => p.status === "APPROVED").length, expectedRs: plan.packs.reduce((s, p) => s + (p.status !== "REJECTED" ? p.expectedRs : 0), 0) }
      : null,
    field: { results: st.results.length, assessedRs: st.results.reduce((s, r) => s + r.assessedRs, 0), hitRate: st.results.length ? hits / st.results.length : 0 },
  };
}

function band(atc: number): EnergyAuditRow["band"] {
  return atc < 0.15 ? "LOW" : atc < 0.25 ? "MEDIUM" : atc < 0.5 ? "HIGH" : "VERY_HIGH";
}

export function quarters(): { key: string; months: number[] }[] {
  // Indian financial-year quarters (Q1 = Apr-Jun)
  const out = new Map<string, number[]>();
  MONTHS.forEach((ym, m) => {
    const [y, mo] = ym.split("-").map(Number);
    const fy = mo >= 4 ? y : y - 1;
    const q = mo >= 4 && mo <= 6 ? 1 : mo >= 7 && mo <= 9 ? 2 : mo >= 10 && mo <= 12 ? 3 : 4;
    const key = `FY${String(fy).slice(2)}-${String(fy + 1).slice(2)} Q${q}`;
    out.set(key, [...(out.get(key) ?? []), m]);
  });
  return Array.from(out, ([key, months]) => ({ key, months })).filter((q) => q.months.length === 3);
}

export function energyAudit(st: State, quarterKey?: string): EnergyAudit {
  const qs = quarters();
  const q = qs.find((x) => x.key === quarterKey) ?? qs[qs.length - 1];
  const set = new Set(q.months);
  const fm = new Map(st.ds.feeders.map((f) => [f.code, f]));
  const acc = new Map<string, { i: number; b: number; br: number; c: number }>();
  const add = (k: string, r: { inputMWh: number; billedMWh: number; billedRs: number; collectedRs: number }) => {
    const a = acc.get(k) ?? { i: 0, b: 0, br: 0, c: 0 };
    a.i += r.inputMWh;
    a.b += r.billedMWh;
    a.br += r.billedRs;
    a.c += r.collectedRs;
    acc.set(k, a);
  };
  for (const r of st.ds.months) {
    if (!set.has(r.m)) continue;
    const f = fm.get(r.feeder)!;
    add(`F:${f.code}`, r);
    add(`D:${f.division}`, r);
    add("ALL", r);
  }
  const row = (key: string, name: string, extra: Partial<EnergyAuditRow> = {}): EnergyAuditRow => {
    const a = acc.get(key)!;
    const be = a.b / a.i;
    const ce = a.c / a.br;
    const atc = 1 - be * ce;
    return { key, name, inputMU: a.i / 1000, billedMU: a.b / 1000, tdLoss: 1 - be, billedCr: a.br / 1e7, collectedCr: a.c / 1e7, ce, atc, band: band(atc), ...extra };
  };
  return {
    quarter: q.key,
    quarters: qs.map((x) => x.key),
    months: q.months.map((m) => MONTHS[m]),
    discom: row("ALL", "Pilot DISCOM (southern Odisha)"),
    divisions: DIVISIONS.map((d) => row(`D:${d.code}`, d.name)),
    feeders: st.ds.feeders.map((f) => row(`F:${f.code}`, f.code, { division: f.division, type: f.type })).sort((a, b) => b.atc - a.atc),
    generatedAt: new Date().toISOString(),
  };
}
