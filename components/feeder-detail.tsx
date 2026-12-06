"use client";

import { Activity, Lightbulb, Route, ShieldAlert, Sparkles, Wrench } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Legend, LineChart, LoadCurve, Waterfall } from "@/components/charts";
import { CountUp, useLive } from "@/components/motion";
import { Badge, Button, Card, CardHeader, ErrorBox, Segmented, Skeleton } from "@/components/ui";
import { CATEGORY_LABEL, DIVISION_BY_CODE, FEEDER_TYPE_LABEL, IRR_COLOR, IRR_LABEL, monthLabel } from "@/lib/domain";
import { inr, mu, num, pct, pp } from "@/lib/format";
import type { FeederDetail as Detail } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const LoadTerrain = dynamic(() => import("@/components/three/load-terrain"), { ssr: false, loading: () => <Skeleton className="h-[340px]" /> });

const REMEDY_ICON = { TECHNICAL: Wrench, COMMERCIAL: ShieldAlert, BILLING: Activity, COLLECTION: Lightbulb };
const REMEDY_TONE = { TECHNICAL: "sky", COMMERCIAL: "ember", BILLING: "navy", COLLECTION: "warn" } as const;

export function FeederDetailPanel({ code }: { code: string }) {
  const { data, error, reload } = useApi<Detail>(`/api/feeders/${code}`);
  const [curveView, setCurveView] = useState<"2d" | "3d">("2d");
  const live = useLive<HTMLDivElement>();
  if (error) return <div className="p-6"><ErrorBox error={error} onRetry={reload} /></div>;
  if (!data)
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  const s = data.summary;
  const input = s.inputMWh;
  const tech = input * s.techPct;
  const comm = input * s.commercialPct;
  const billed = s.billedMWh;
  const coll = billed * (1 - s.ce);
  const below = s.be < s.expectedRange[0];

  return (
    <div ref={live} className="space-y-4 p-6">
      <div className="pr-10">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-xl font-semibold text-ink">{s.code}</h2>
          <Badge tone="navy">{FEEDER_TYPE_LABEL[s.type]}</Badge>
          <Badge>{DIVISION_BY_CODE[s.division].name}</Badge>
          {s.suspected && <Badge tone="warn">On historical suspicion list</Badge>}
          {s.sensitive && <Badge tone="bad">Police support advised</Badge>}
        </div>
        <p className="mt-1 text-[13px] text-muted">
          {s.lengthKm} km network · {num(s.dtCount)} DTs · {num(s.consumers)} consumers · {s.inspections12} inspections in the last 12 months
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { l: "AT&C loss", v: <CountUp value={s.atc} format={(v) => pct(v)} />, c: s.atc > 0.25 ? "text-bad" : s.atc > 0.15 ? "text-warn" : "text-good" },
          { l: "Billing efficiency", v: <CountUp value={s.be} format={(v) => pct(v)} />, c: below ? "text-bad" : "text-ink" },
          { l: "Model expects", v: `${pct(s.expectedRange[0], 0)}–${pct(s.expectedRange[1], 0)}`, c: "text-ink" },
          { l: "Leakage / yr", v: <CountUp value={s.lossRs} format={inr} />, c: "text-ink" },
        ].map((k) => (
          <div key={k.l} data-reveal className="surface-card rounded-2xl border border-line bg-surface p-3.5">
            <p className="text-[11.5px] uppercase tracking-wide text-muted">{k.l}</p>
            <p className={`mt-1 text-xl font-semibold tnum ${k.c}`}>{k.v}</p>
          </div>
        ))}
      </div>

      {below && (
        <div className="flex gap-3 rounded-2xl border border-ember/25 bg-ember-soft p-4 text-[13px] text-ink">
          <Sparkles size={18} className="mt-0.5 shrink-0 text-ember" />
          <p>
            Billing is <b>{pp(s.gap)}</b> below what load-curve physics and neighbouring feeders explain. The unexplained gap is about{" "}
            <b>{mu(Math.abs(s.gap) * input)}</b> a year: most likely new commercial loss. Prioritise this feeder in the raid planner.
          </p>
        </div>
      )}

      <Card>
        <CardHeader title="Energy waterfall, latest 12 months" subtitle="From energy sent out to money realised. Technical loss comes from the feeder's own 15-minute load curve." />
        <Waterfall
          format={(v) => mu(v)}
          steps={[
            { label: "Input", value: input, kind: "total" },
            { label: "Technical", value: tech, kind: "loss", color: "var(--color-sky)" },
            { label: "Commercial", value: comm, kind: "loss", color: "var(--color-ember)" },
            { label: "Billed", value: billed, kind: "total", color: "var(--color-navy-2)" },
            { label: "Not collected", value: coll, kind: "loss", color: "var(--color-amber)" },
            { label: "Realised", value: billed - coll, kind: "total", color: "var(--color-good)" },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Billing efficiency: actual vs model"
          subtitle="Out-of-fold prediction (this feeder was never in training) with a 90% conformal range"
          action={
            <Legend
              items={[
                { label: "Actual", color: "var(--color-navy)" },
                { label: "Model", color: "var(--color-sky)", dashed: true },
                { label: "90% range", color: "var(--color-sky)", band: true },
              ]}
            />
          }
        />
        <LineChart
          data={data.series}
          xKey="month"
          series={[
            { key: "be", label: "Actual BE", color: "var(--color-navy)" },
            { key: "expected", label: "Model BE", color: "var(--color-sky)", dashed: true },
          ]}
          band={{ lo: "lo", hi: "hi", color: "var(--color-sky)", label: "90% range" }}
          yFormat={(v) => pct(v, 0)}
          xFormat={(v) => monthLabel(String(v))}
          markers={data.series.map((r, i) => (r.cyclone && !data.series[i - 1]?.cyclone ? { index: i, label: "cyclone" } : null)).filter((x): x is { index: number; label: string } => !!x)}
          height={220}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title={curveView === "2d" ? `15-minute load curve · ${monthLabel(data.profileMonth)}` : "Load terrain · last 12 months"}
            subtitle={`Load factor ${data.profileStats.lf.toFixed(2)} · night ${data.profileStats.nightRatio.toFixed(2)}× average · evening ${data.profileStats.eveRatio.toFixed(2)}× midday`}
            action={
              <Segmented
                value={curveView}
                onChange={setCurveView}
                options={[
                  { value: "2d", label: "Day" },
                  { value: "3d", label: "3D year" },
                ]}
              />
            }
          />
          {curveView === "2d" ? (
            <>
              <div className="mb-1 flex justify-end">
                <Legend items={[{ label: "This feeder", color: "var(--color-sky)" }, { label: "Similar feeders", color: "var(--color-subtle)", dashed: true }]} />
              </div>
              <LoadCurve profile={data.profile} peer={data.peerProfile} />
            </>
          ) : (
            <LoadTerrain months={data.profiles12} />
          )}
          <p className="mt-2 text-[12px] text-muted">
            Unmetered hooking shows up as extra night and evening draw against similar feeders. A low load factor also raises I²R loss: loss ∝ peak² × LLF.
          </p>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Why the model expects this" subtitle={`Contributions to predicted BE (${pct(data.predBE)}) from a ${pct(data.baseBE)} average`} />
          <ul className="space-y-2.5">
            {data.drivers.map((d) => (
              <li key={d.text} className="text-[13px]">
                <div className="flex justify-between gap-2">
                  <span className="text-ink">{d.text}</span>
                  <span className={`shrink-0 font-semibold tnum ${d.impact > 0 ? "text-bad" : "text-good"}`}>{d.impact > 0 ? "−" : "+"}{(Math.abs(d.impact) * 100).toFixed(1)} pp</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-surface-3">
                  <div
                    data-grow="x"
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, (Math.abs(d.impact) / Math.max(...data.drivers.map((x) => Math.abs(x.impact)))) * 100)}%`, background: d.impact > 0 ? "var(--color-ember)" : "var(--color-good)" }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Recommended remedies" subtitle="Ranked by rough annual value. Engineering decides; NIRIKSHA only proposes." />
        {s.remedies.length === 0 ? (
          <p className="text-sm text-muted">This feeder is close to target; keep routine monitoring.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {s.remedies.map((r) => {
              const Icon = REMEDY_ICON[r.kind];
              return (
                <div key={r.title} className="rounded-xl border border-line p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon size={16} className="text-navy" />
                      <p className="text-[13.5px] font-medium text-ink">{r.title}</p>
                    </div>
                    <Badge tone={REMEDY_TONE[r.kind]}>{r.kind.toLowerCase()}</Badge>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{r.detail}</p>
                  <p className="mt-2 text-[12.5px] font-medium text-good">≈ {inr(r.valueRs)} / yr</p>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Consumers to inspect on this feeder"
          subtitle="Highest expected ₹ assessment among consumers not inspected in 12 months"
          action={
            <Link href={`/raid-planner?division=${s.division}`}>
              <Button size="sm" variant="ember">
                <Route size={14} /> Plan raids
              </Button>
            </Link>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11.5px] uppercase tracking-wide text-muted">
                <th className="pb-2 font-medium">Consumer</th>
                <th className="pb-2 font-medium">Likely finding</th>
                <th className="pb-2 text-right font-medium">Expected ₹</th>
                <th className="hidden pb-2 pl-6 font-medium md:table-cell">Top reason</th>
              </tr>
            </thead>
            <tbody>
              {data.topCandidates.map((c) => (
                <tr key={c.id} className="border-t border-line align-top">
                  <td className="py-2">
                    <p className="font-mono text-[12.5px] text-ink">{c.id}</p>
                    <p className="text-[11.5px] text-muted">
                      {CATEGORY_LABEL[c.category]} · {c.sanctionedKW} kW · {c.dt}
                    </p>
                  </td>
                  <td className="py-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: IRR_COLOR[c.topClass] }} />
                      {IRR_LABEL[c.topClass]}
                    </span>
                    <p className="text-[11.5px] text-muted" title="Probabilities learnt from past inspection records, which lean towards already-suspected areas. Use them to rank, not as proof.">
                      {pct(c.proba[c.topClass], 0)} this finding · {pct(c.pIrregular, 0)} any
                    </p>
                  </td>
                  <td className="py-2 text-right">
                    <p className="font-semibold tnum">{inr(c.expectedRs)}</p>
                    <p className="text-[11px] text-muted tnum">
                      {inr(c.rangeRs[0])}–{inr(c.rangeRs[1])}
                    </p>
                  </td>
                  <td className="hidden py-2 pl-6 text-[12.5px] text-muted md:table-cell">{c.reasons.find((r) => r.impact > 0)?.text ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
