"use client";

import { Braces, CheckCircle2, FlaskConical, Loader2, Play, ShieldCheck, Target } from "lucide-react";
import { useState } from "react";
import { BarList, ConfusionMatrix, GroupedBars, Legend, LineChart } from "@/components/charts";
import { CountUp } from "@/components/motion";
import { PageIntro } from "@/components/shell";
import { Badge, Button, Card, CardHeader, ErrorBox, Field, inputCls, PageSkeleton, Select } from "@/components/ui";
import { CATEGORIES, CATEGORY_LABEL, FEEDER_TYPE_LABEL, IRR_CLASSES, IRR_COLOR, IRR_LABEL, PDF_TARGETS, type ConsumerCategory, type MeterType } from "@/lib/domain";
import { inr, pct, shortDate } from "@/lib/format";
import type { ConsumerScore, FeederSummary, ModelsPayload } from "@/lib/types";
import { api, useApi } from "@/lib/use-api";

const FEATURE_LABEL: Record<string, string> = {
  logInput: "Input energy",
  lengthKm: "Network length",
  consPerKm: "Consumer density",
  lf: "Load factor (15-min)",
  nightRatio: "Night load ratio",
  eveRatio: "Evening peak ratio",
  physTech: "Physics technical loss",
  moySin: "Season (sin)",
  moyCos: "Season (cos)",
  cyclone: "Cyclone month",
  coastal: "Coastal division",
  nbrDivBE: "Neighbouring feeders' BE",
  nbrTypeBE: "Similar feeders' BE",
  logKW: "Sanctioned load",
  meterAge: "Meter age",
  logKWh: "Average consumption",
  util: "Use vs load norm",
  drop: "Consumption drop",
  zeroMonths: "Zero-reading months",
  provisionalBills: "Provisional bills",
  arrearsMonths: "Arrears",
  dtPriorIrr: "Past bookings on DT",
  feederBE: "Feeder billing efficiency",
  feederNight: "Feeder night load",
  feederLen: "Feeder length",
};
const fl = (k: string) =>
  FEATURE_LABEL[k] ??
  (k.startsWith("type_") || k.startsWith("ftype_")
    ? `${FEEDER_TYPE_LABEL[k.split("_")[1] as keyof typeof FEEDER_TYPE_LABEL]} feeder`
    : k.startsWith("cat_")
      ? `${CATEGORY_LABEL[k.slice(4) as ConsumerCategory]} category`
      : k.startsWith("meter_")
        ? `${k.slice(6).toLowerCase()} meter`
        : k);

export default function ModelLab() {
  const { data, error, reload } = useApi<ModelsPayload>("/api/models");
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const m = data.metrics;

  const headline = [
    {
      l: "Billed energy · WAPE",
      v: <CountUp value={m.be.wapeModel} format={(v) => v.toFixed(3)} />,
      base: m.be.wapeBaseline.toFixed(3),
      baseDesc: `input × ${m.be.baselineFactor.toFixed(3)}`,
      target: `≤ ${PDF_TARGETS.wapeTarget}`,
      ok: m.be.wapeModel <= PDF_TARGETS.wapeTarget,
      lift: `${pct(1 - m.be.wapeModel / m.be.wapeBaseline, 0)} lower error`,
    },
    {
      l: "Irregularity type · macro-F1",
      v: <CountUp value={m.cls.macroF1Model} format={(v) => v.toFixed(3)} />,
      base: m.cls.macroF1Baseline.toFixed(3),
      baseDesc: "most common type per division",
      target: `≥ ${PDF_TARGETS.f1Target}`,
      ok: m.cls.macroF1Model >= PDF_TARGETS.f1Target,
      lift: `${(m.cls.macroF1Model / Math.max(0.01, m.cls.macroF1Baseline)).toFixed(1)}× baseline`,
    },
    {
      l: "Field value · ₹ per 100 inspections",
      v: <CountUp value={m.field.perHundredModel} format={inr} />,
      base: inr(m.field.perHundredToday),
      baseDesc: "today's order (tip-offs, suspicion)",
      target: "> today",
      ok: m.field.perHundredModel > m.field.perHundredToday,
      lift: `+${pct(m.field.perHundredModel / m.field.perHundredToday - 1, 0)} per visit`,
    },
  ];

  return (
    <div className="space-y-5">
      <PageIntro eyebrow="Validation you can audit" title="Model lab">
        Every score here is measured on feeders and consumers the model never saw in training (grouped 5-fold cross-validation, mirroring the hidden split). Both baselines
        from the concept note are reproduced first.
      </PageIntro>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {headline.map((h) => (
          <Card key={h.l}>
            <div className="flex items-start justify-between">
              <p className="text-[12.5px] font-medium uppercase tracking-wide text-muted">{h.l}</p>
              {h.ok ? (
                <Badge tone="good">
                  <CheckCircle2 size={11} /> target met
                </Badge>
              ) : (
                <Badge tone="warn">below target</Badge>
              )}
            </div>
            <p className="mt-2 text-[32px] font-semibold leading-none text-ink tnum">{h.v}</p>
            <p className="mt-1 text-[13px] font-medium text-good">{h.lift}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
              <div className="rounded-lg bg-surface-2 p-2">
                <p className="text-muted">Baseline</p>
                <p className="font-semibold text-ink tnum">{h.base}</p>
                <p className="text-[11px] text-muted">{h.baseDesc}</p>
              </div>
              <div className="rounded-lg bg-surface-2 p-2">
                <p className="text-muted">Concept-note target</p>
                <p className="font-semibold text-ink tnum">{h.target}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            icon={<Target size={17} />}
            title="Billed-energy error by feeder type"
            subtitle={`WAPE on ${m.be.nRows.toLocaleString("en-IN")} feeder-months across ${m.be.nFeeders} unseen feeders`}
            action={<Legend items={[{ label: "Model", color: "var(--color-navy)" }, { label: "Baseline", color: "var(--color-faint)" }]} />}
          />
          <GroupedBars
            groups={m.be.byType.map((t) => ({ label: FEEDER_TYPE_LABEL[t.type], values: [t.wapeModel, t.wapeBaseline] }))}
            series={[
              { label: "Model", color: "var(--color-navy)" },
              { label: "Baseline", color: "var(--color-faint)" },
            ]}
            format={(v) => v.toFixed(2)}
          />
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[12px] font-medium uppercase tracking-wide text-muted">Robustness</p>
              <table className="w-full text-[12.5px]">
                <tbody>
                  {m.be.robustness.map((r) => (
                    <tr key={r.name} className="border-t border-line">
                      <td className="py-1.5 text-ink">{r.name}</td>
                      <td className="py-1.5 text-right font-semibold tnum">{r.wape.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1 text-[12px] font-medium uppercase tracking-wide text-muted">
                <ShieldCheck size={13} /> Conformal ranges
              </p>
              <p className="text-[12.5px] text-ink">
                90% target · <b className="tnum">{pct(m.be.coverage)}</b> actual coverage (cross-conformal, by feeder type)
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(data.conformal).map(([t, q]) => (
                  <Badge key={t} tone="sky">
                    {FEEDER_TYPE_LABEL[t as keyof typeof FEEDER_TYPE_LABEL]} ±{(q * 100).toFixed(1)} pp
                  </Badge>
                ))}
              </div>
              <p className="mt-2 text-[12px] text-muted">₹ ranges: 80% target, {pct(m.field.amtCoverage)} actual.</p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<FlaskConical size={17} />}
            title="Irregularity type: F1 per class"
            subtitle={`${m.cls.nRows.toLocaleString("en-IN")} inspections · per-class thresholds tuned on one CV repeat, scored on another`}
            action={<Legend items={[{ label: "Model", color: "var(--color-ember)" }, { label: "Baseline", color: "var(--color-faint)" }]} />}
          />
          <GroupedBars
            groups={m.cls.perClass.map((c) => ({ label: c.cls, values: [c.f1, c.f1Baseline] }))}
            series={[
              { label: "Model", color: "var(--color-ember)" },
              { label: "Baseline", color: "var(--color-faint)" },
            ]}
            format={(v) => v.toFixed(2)}
          />
          <p className="mt-2 text-[12px] text-muted">
            Threshold tuning moves macro-F1 from {m.cls.macroF1Untuned.toFixed(3)} to {m.cls.macroF1Model.toFixed(3)}. Rare FSMTR, MISUSE and NOIRR classes stay the
            noisiest.
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader
            title="Cumulative ₹ found vs share of inspections"
            subtitle={`If squads could only make ${pct(m.field.capacityShare, 0)} of these visits, ranking by expected ₹ finds ${inr(m.field.perHundredModel)} per 100 vs ${inr(m.field.perHundredToday)} today`}
            action={
              <Legend
                items={[
                  { label: "NIRIKSHA", color: "var(--color-ember)" },
                  { label: "Today's order", color: "var(--color-navy)", dashed: true },
                  { label: "Random", color: "var(--color-subtle)", dashed: true },
                ]}
              />
            }
          />
          <LineChart
            data={m.field.gains}
            xKey="x"
            series={[
              { key: "model", label: "NIRIKSHA", color: "var(--color-ember)" },
              { key: "today", label: "Today", color: "var(--color-navy)", dashed: true },
              { key: "random", label: "Random", color: "var(--color-subtle)", dashed: true, width: 1.5 },
            ]}
            yFormat={(v) => pct(v, 0)}
            xFormat={(v) => pct(Number(v), 0)}
            yDomain={[0, 1]}
            area="model"
          />
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Confusion matrix" subtitle="Out-of-fold, after per-class thresholds" />
          <ConfusionMatrix matrix={m.cls.confusion} labels={IRR_CLASSES} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="What drives billing efficiency" subtitle="Share of tree splits, final model" />
          <BarList items={m.be.importance.map((i) => ({ label: fl(i.feature), value: i.share, color: "var(--color-sky)" }))} format={(v) => pct(v, 1)} />
        </Card>
        <Card>
          <CardHeader title="What drives inspection outcomes" subtitle="Share of tree splits, final model" />
          <BarList items={m.cls.importance.map((i) => ({ label: fl(i.feature), value: i.share, color: "var(--color-ember)" }))} format={(v) => pct(v, 1)} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Version history" subtitle="Each retrain adds field results and is re-validated" />
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="pb-2 font-medium">Version</th>
                <th className="pb-2 text-right font-medium">WAPE</th>
                <th className="pb-2 text-right font-medium">F1</th>
                <th className="pb-2 text-right font-medium">₹/100</th>
                <th className="pb-2 text-right font-medium">Field</th>
              </tr>
            </thead>
            <tbody>
              {data.history
                .slice()
                .reverse()
                .map((h) => (
                  <tr key={h.version} className="border-t border-line">
                    <td className="py-2">
                      <p className="font-medium text-ink">v{h.version}</p>
                      <p className="text-[11px] text-muted">{shortDate(h.trainedAt)}</p>
                    </td>
                    <td className="py-2 text-right tnum">{h.wape.toFixed(3)}</td>
                    <td className="py-2 text-right tnum">{h.macroF1.toFixed(3)}</td>
                    <td className="py-2 text-right tnum">{inr(h.perHundred)}</td>
                    <td className="py-2 text-right tnum">{h.fieldResults}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
        <ScoringPlayground />
      </div>
    </div>
  );
}

function ScoringPlayground() {
  const feeders = useApi<FeederSummary[]>("/api/feeders");
  const [form, setForm] = useState({
    feeder: "",
    category: "DOM" as ConsumerCategory,
    sanctionedKW: "2",
    meter: "EM" as MeterType,
    meterAge: "11",
    kwh: "180,175,190,170,185,178,95,90,88,0,84,80",
    provisionalBills: "3",
    arrearsMonths: "2",
    dtPriorIrr: "2",
  });
  const [res, setRes] = useState<ConsumerScore | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const feeder = form.feeder || feeders.data?.find((f) => f.type === "TRIBAL")?.code || feeders.data?.[0]?.code || "";
  const payload = {
    feeder,
    category: form.category,
    sanctionedKW: Number(form.sanctionedKW),
    meter: form.meter,
    meterAge: Number(form.meterAge),
    kwh12: form.kwh.split(/[,\s]+/).filter(Boolean).map(Number),
    provisionalBills: Number(form.provisionalBills),
    arrearsMonths: Number(form.arrearsMonths),
    dtPriorIrr: Number(form.dtPriorIrr),
  };
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await api<ConsumerScore>("/api/score", { body: payload }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof form) => (v: string) => setForm({ ...form, [k]: v });
  return (
    <Card className="xl:col-span-3">
      <CardHeader icon={<Braces size={17} />} title="Scoring API playground" subtitle="POST /api/score — the same endpoint a billing system or mobile app would call" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Feeder">
          <Select value={feeder} onChange={set("feeder")}>
            {(feeders.data ?? []).map((f) => (
              <option key={f.code} value={f.code}>
                {f.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category">
          <Select value={form.category} onChange={set("category")}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Meter">
          <Select value={form.meter} onChange={set("meter")}>
            <option value="EM">Electromechanical</option>
            <option value="STATIC">Static</option>
            <option value="SMART">Smart</option>
          </Select>
        </Field>
        <Field label="Sanctioned kW">
          <input className={inputCls} value={form.sanctionedKW} onChange={(e) => set("sanctionedKW")(e.target.value)} />
        </Field>
        <Field label="Meter age (yrs)">
          <input className={inputCls} value={form.meterAge} onChange={(e) => set("meterAge")(e.target.value)} />
        </Field>
        <Field label="Provisional bills">
          <input className={inputCls} value={form.provisionalBills} onChange={(e) => set("provisionalBills")(e.target.value)} />
        </Field>
        <Field label="Arrears (months)">
          <input className={inputCls} value={form.arrearsMonths} onChange={(e) => set("arrearsMonths")(e.target.value)} />
        </Field>
        <Field label="Past bookings on DT">
          <input className={inputCls} value={form.dtPriorIrr} onChange={(e) => set("dtPriorIrr")(e.target.value)} />
        </Field>
        <div className="col-span-2 md:col-span-4">
          <Field label="Billed kWh, last 12 months (oldest first)">
            <input className={`${inputCls} font-mono text-[12.5px]`} value={form.kwh} onChange={(e) => set("kwh")(e.target.value)} />
          </Field>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={run} disabled={busy || !feeder}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Score consumer
        </Button>
        {err && <span className="text-[13px] text-bad">{err}</span>}
      </div>
      {res && (
        <div className="rise mt-4 grid grid-cols-1 gap-4 rounded-xl border border-line bg-surface-2/60 p-4 md:grid-cols-3">
          <div>
            <p className="text-[11.5px] uppercase tracking-wide text-muted">Expected assessment</p>
            <p className="text-2xl font-semibold text-ink tnum">{inr(res.expectedRs)}</p>
            <p className="text-[12px] text-muted tnum">
              80% range {inr(res.rangeRs[0])}–{inr(res.rangeRs[1])}
            </p>
            <p className="mt-2 text-[13px]">
              <b>{pct(res.pIrregular, 0)}</b> chance of an irregularity
            </p>
          </div>
          <div>
            <p className="mb-1 text-[11.5px] uppercase tracking-wide text-muted">Type probabilities</p>
            {IRR_CLASSES.map((k) => (
              <div key={k} className="flex items-center gap-2 text-[12px]">
                <span className="w-28 truncate">{IRR_LABEL[k]}</span>
                <div className="h-1.5 flex-1 rounded-full bg-surface-3">
                  <div className="h-full rounded-full" style={{ width: `${res.proba[k] * 100}%`, background: IRR_COLOR[k] }} />
                </div>
                <span className="w-9 text-right tnum">{pct(res.proba[k], 0)}</span>
              </div>
            ))}
          </div>
          <div>
            <p className="mb-1 text-[11.5px] uppercase tracking-wide text-muted">Reasons</p>
            <ul className="space-y-1 text-[12.5px]">
              {res.reasons.map((r) => (
                <li key={r.text} className="flex gap-1.5">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${r.impact > 0 ? "bg-ember" : "bg-good"}`} />
                  {r.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <details className="mt-3 text-[12px]">
        <summary className="cursor-pointer text-muted hover:text-ink">Show request body</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-navy-deep p-3 text-[11.5px] text-sky-100">{JSON.stringify(payload, null, 2)}</pre>
      </details>
    </Card>
  );
}
