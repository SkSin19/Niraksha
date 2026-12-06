// Usage: npx jiti scripts/train-report.ts  — trains all models and prints the validation report.
import { generateDataset } from "../lib/server/data";
import { trainAll } from "../lib/server/engine";

const t0 = Date.now();
const ds = generateDataset();
const atc = (() => {
  const r = ds.months.filter((m) => m.m >= 12);
  const i = r.reduce((s, x) => s + x.inputMWh, 0), b = r.reduce((s, x) => s + x.billedMWh, 0);
  const br = r.reduce((s, x) => s + x.billedRs, 0), c = r.reduce((s, x) => s + x.collectedRs, 0);
  return { be: b / i, ce: c / br, atc: 1 - (b / i) * (c / br) };
})();
const dist: Record<string, number> = {};
for (const x of ds.inspections) dist[x.result] = (dist[x.result] ?? 0) + 1;
console.log("feeders", ds.feeders.length, "rows", ds.months.length, "consumers", ds.consumers.length, "inspections", ds.inspections.length);
console.log("latest-12m", atc, "class dist", dist, `gen ${Date.now() - t0}ms`);
void (async () => {
const m = await trainAll(ds, 1, (s) => console.log("  ", s));
const r = m.metrics;
console.log("BE", { wape: r.be.wapeModel.toFixed(3), base: r.be.wapeBaseline.toFixed(3), factor: r.be.baselineFactor.toFixed(3), cov: r.be.coverage.toFixed(3) });
console.log("BE robustness", r.be.robustness.map((x) => `${x.name}: ${x.wape.toFixed(3)}`));
console.log("BE byType", r.be.byType.map((x) => `${x.type} ${x.wapeModel.toFixed(3)}/${x.wapeBaseline.toFixed(3)}`));
console.log("BE imp", r.be.importance.slice(0, 6));
console.log("CLS", { f1: r.cls.macroF1Model.toFixed(3), untuned: r.cls.macroF1Untuned.toFixed(3), base: r.cls.macroF1Baseline.toFixed(3) });
console.log("CLS per class", r.cls.perClass.map((p) => `${p.cls} f1=${p.f1.toFixed(2)} base=${p.f1Baseline.toFixed(2)} n=${p.support}`));
console.log("FIELD", { model: Math.round(r.field.perHundredModel), today: Math.round(r.field.perHundredToday), rnd: Math.round(r.field.perHundredRandom), hitM: r.field.hitRateModel.toFixed(2), hitT: r.field.hitRateToday.toFixed(2), amtCov: r.field.amtCoverage.toFixed(2) });
console.log(`total ${Date.now() - t0}ms`);
})();
