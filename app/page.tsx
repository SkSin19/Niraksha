"use client";

import { AlertTriangle, ArrowRight, Factory, Gauge, IndianRupee, Route, Target, TrendingDown, Wallet } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { BarList, Legend, LineChart, Sparkline, StackBar } from "@/components/charts";
import { CountUp, Magnetic, useInView } from "@/components/motion";
import { PageIntro } from "@/components/shell";
import { Badge, Button, Card, CardHeader, Delta, ErrorBox, PageSkeleton, Skeleton, Stat } from "@/components/ui";
import { useFeeders } from "@/lib/feeders-cache";
import { DIVISION_BY_CODE, FEEDER_TYPE_LABEL, monthLabel, RDSS_TARGET } from "@/lib/domain";
import { inr, mu, pct, pp } from "@/lib/format";
import type { Overview } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const GridTwin = dynamic(() => import("@/components/three/grid-twin"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

/** RDSS gauge: where AT&C sits against the 12–15% target band (0–40% scale). */
function TargetGauge({ value }: { value: number }) {
  const max = 0.4;
  const r = 64;
  const c = Math.PI * r;
  const at = (v: number) => Math.min(1, v / max) * c;
  return (
    <svg viewBox="0 0 160 92" className="w-full max-w-[220px]" role="img" aria-label={`AT&C ${pct(value)} against the RDSS target of 12 to 15 percent`}>
      <path d="M16 84a64 64 0 0 1 128 0" fill="none" stroke="var(--color-surface-3)" strokeWidth="12" strokeLinecap="round" />
      <path d="M16 84a64 64 0 0 1 128 0" fill="none" stroke="var(--color-good)" strokeWidth="12" strokeDasharray={`0 ${at(RDSS_TARGET.low)} ${at(RDSS_TARGET.high) - at(RDSS_TARGET.low)} ${c}`} opacity="0.55" />
      <path data-draw="" d="M16 84a64 64 0 0 1 128 0" fill="none" stroke="url(#gaugeGrad)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${at(value)} ${c}`} />
      <defs>
        <linearGradient id="gaugeGrad" x1="0" x2="1">
          <stop offset="0%" stopColor="var(--color-amber)" />
          <stop offset="100%" stopColor="var(--color-ember)" />
        </linearGradient>
      </defs>
      <text x="16" y="91" fontSize="8" fill="var(--color-muted)" textAnchor="middle">0</text>
      <text x="144" y="91" fontSize="8" fill="var(--color-muted)" textAnchor="middle">40%</text>
    </svg>
  );
}

function Hero({ data }: { data: Overview }) {
  const feeders = useFeeders();
  const { ref: viewRef, seen, visible } = useInView<HTMLDivElement>("0px");
  const k = data.kpi;
  const below = data.anomalies.length;
  return (
    <Card pad={false} className="relative overflow-hidden">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px]">
        <div ref={viewRef} className="relative min-h-[420px] border-b border-line xl:border-b-0 xl:border-r">
          <div className="pointer-events-none absolute left-4 top-4 z-10">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-sky">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-sky text-sky" /> Grid twin · live
            </p>
            <p className="mt-0.5 text-[13px] text-muted">8 divisions · {feeders?.length ?? "…"} feeders · energy flowing, leaks in ember</p>
          </div>
          {seen && feeders ? <GridTwin divisions={data.divisions} feeders={feeders} active={visible} height={440} /> : <Skeleton className="h-[440px] w-full rounded-none" />}
        </div>
        <div className="flex flex-col gap-4 p-5">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wide text-muted">AT&C loss · latest 12 months</p>
            <p className="mt-1 text-[44px] font-semibold leading-none tracking-tight text-ink tnum">
              <CountUp value={k.atc} format={(v) => pct(v)} />
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted">
              <Delta value={k.atc - k.atcPrev} format={(v) => pp(v)} /> vs prior year
            </p>
          </div>
          <div className="flex flex-col items-center">
            <TargetGauge value={k.atc} />
            <p className="-mt-1 text-[11.5px] text-muted">
              RDSS target <b className="text-good">{pct(RDSS_TARGET.low, 0)}–{pct(RDSS_TARGET.high, 0)}</b> · gap {pp(k.atc - RDSS_TARGET.high)}
            </p>
          </div>
          <div className="space-y-1.5">
            <StackBar
              height={10}
              segments={[
                { value: k.techPct, color: "var(--color-sky)", label: "Technical" },
                { value: k.commercialPct, color: "var(--color-ember)", label: "Commercial" },
                { value: k.collectionPct, color: "var(--color-amber)", label: "Collection" },
              ]}
            />
            <div className="flex justify-between text-[11px] text-muted tnum">
              <span>tech {pct(k.techPct, 1)}</span>
              <span>commercial {pct(k.commercialPct, 1)}</span>
              <span>collection {pct(k.collectionPct, 1)}</span>
            </div>
          </div>
          <Link href="/feeders?view=anomaly" className="group mt-auto flex items-center gap-3 rounded-xl border border-ember/30 bg-ember-soft p-3 transition hover:border-ember/60">
            <AlertTriangle size={18} className="shrink-0 text-ember" />
            <span className="flex-1 text-[12.5px] text-ink">
              <b className="tnum">{below}</b> feeder{below === 1 ? "" : "s"} billing below the model&apos;s range
            </span>
            <ArrowRight size={14} className="text-ember transition group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </Card>
  );
}

export default function CommandCentre() {
  const { data, error, reload } = useApi<Overview>("/api/overview");
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const k = data.kpi;
  const cyclone = data.monthly.findIndex((m) => m.month === "2025-10");
  const maxLoss = Math.max(...data.divisions.map((d) => d.atc));

  return (
    <div className="space-y-5">
      <PageIntro
        eyebrow="Command centre"
        title="Where the DISCOM is losing energy, and what to do today"
        action={
          <Magnetic>
            <Link href="/raid-planner">
              <Button variant="ember" className="shadow-lg shadow-ember/25">
                <Route size={16} /> Plan today&apos;s raids
              </Button>
            </Link>
          </Magnetic>
        }
      >
        Latest 12 months of masked feeder energy, billing and collection, with loss split into technical, billing and collection parts.
      </PageIntro>

      <Hero data={data} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="AT&C loss"
          icon={<Gauge size={18} />}
          value={<CountUp value={k.atc} format={(v) => pct(v)} />}
          tone={k.atc > RDSS_TARGET.high ? "bad" : "good"}
          sub={
            <>
              <Delta value={k.atc - k.atcPrev} format={(v) => pp(v)} /> vs prior year · RDSS target {pct(RDSS_TARGET.low, 0)}–{pct(RDSS_TARGET.high, 0)}
            </>
          }
        />
        <Stat
          label="Billing efficiency"
          icon={<Factory size={18} />}
          value={<CountUp value={k.be} format={(v) => pct(v)} />}
          sub={
            <>
              <Delta value={k.be - k.bePrev} goodWhen="up" format={(v) => pp(v)} /> · {mu(k.inputMU * 1000)} input, {mu(k.lossMU * 1000)} not billed
            </>
          }
        />
        <Stat
          label="Collection efficiency"
          icon={<Wallet size={18} />}
          value={<CountUp value={k.ce} format={(v) => pct(v)} />}
          sub={
            <>
              <Delta value={k.ce - k.cePrev} goodWhen="up" format={(v) => pp(v)} /> vs prior year
            </>
          }
        />
        <Stat label="Revenue leakage / yr" icon={<IndianRupee size={18} />} value={<CountUp value={k.lossRs} format={inr} />} sub={`${k.feeders} feeders · energy not billed + dues not collected`} tone="warn" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="AT&C loss trend"
            subtitle="Monthly, all pilot feeders. The green band is the RDSS target."
            action={<Legend items={[{ label: "AT&C loss", color: "var(--color-ember)" }, { label: "Billing loss (1 − BE)", color: "var(--color-navy)", dashed: true }]} />}
          />
          <LineChart
            data={data.monthly.map((m) => ({ ...m, bl: 1 - m.be }))}
            xKey="month"
            series={[
              { key: "atc", label: "AT&C loss", color: "var(--color-ember)" },
              { key: "bl", label: "Billing loss", color: "var(--color-navy)", dashed: true, width: 1.6 },
            ]}
            area="atc"
            target={{ lo: RDSS_TARGET.low, hi: RDSS_TARGET.high, label: "RDSS 12–15%" }}
            yFormat={(v) => pct(v, 0)}
            xFormat={(v) => monthLabel(String(v))}
            markers={cyclone >= 0 ? [{ index: cyclone, label: "cyclone" }] : []}
            yDomain={[0.05, Math.max(...data.monthly.map((m) => m.atc)) + 0.05]}
          />
        </Card>

        <Card>
          <CardHeader title="Where the loss comes from" subtitle="Share of input energy, latest 12 months" />
          <div className="space-y-4">
            <StackBar
              height={14}
              segments={[
                { value: k.techPct, color: "var(--color-sky)", label: "Technical" },
                { value: k.commercialPct, color: "var(--color-ember)", label: "Commercial" },
                { value: k.collectionPct, color: "var(--color-amber)", label: "Collection" },
              ]}
            />
            {[
              { l: "Technical (I²R, from 15-min load curves)", v: k.techPct, c: "var(--color-sky)", d: "Long LT lines, low load factor, cyclone damage" },
              { l: "Commercial (theft, unbilled, bad meters)", v: k.commercialPct, c: "var(--color-ember)", d: "What raid packs and meter replacement recover" },
              { l: "Collection (billed but not paid)", v: k.collectionPct, c: "var(--color-amber)", d: "Arrears, disputes, disconnection drives" },
            ].map((r) => (
              <div key={r.l} className="flex gap-3">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.c }} />
                <div className="flex-1">
                  <div className="flex justify-between text-[13px]">
                    <span className="font-medium text-ink">{r.l}</span>
                    <span className="font-semibold text-ink tnum">{pct(r.v)}</span>
                  </div>
                  <p className="text-[12px] text-muted">{r.d}</p>
                </div>
              </div>
            ))}
            <div className="rounded-xl bg-navy/5 p-3 text-[12.5px] leading-relaxed text-navy">
              <b>Commercial loss is the biggest lever.</b> Every 0.1 pp of AT&C is worth about ₹5 crore a year to the DISCOM.
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Divisions ranked by AT&C loss" subtitle="Latest 12 months · bar shows loss against the worst division" />
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11.5px] uppercase tracking-wide text-muted">
                  <th className="pb-2 font-medium">Division</th>
                  <th className="pb-2 font-medium">AT&C</th>
                  <th className="hidden pb-2 font-medium sm:table-cell">BE</th>
                  <th className="hidden pb-2 font-medium sm:table-cell">CE</th>
                  <th className="pb-2 text-right font-medium">Leakage / yr</th>
                  <th className="hidden pb-2 text-right font-medium md:table-cell">Worst feeder</th>
                </tr>
              </thead>
              <tbody>
                {data.divisions.map((d) => (
                  <tr key={d.code} className="border-t border-line">
                    <td className="py-2.5">
                      <Link href={`/feeders?division=${d.code}`} className="font-medium text-ink hover:text-navy hover:underline">
                        {d.name}
                      </Link>
                      <p className="text-[11.5px] text-muted">{d.feeders} feeders</p>
                    </td>
                    <td className="w-40 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-12 font-semibold tnum" style={{ color: d.atc > 0.25 ? "var(--color-bad)" : d.atc > RDSS_TARGET.high ? "var(--color-warn)" : "var(--color-good)" }}>
                          {pct(d.atc)}
                        </span>
                        <div className="h-1.5 flex-1 rounded-full bg-surface-3">
                          <div data-grow="x" className="h-full rounded-full bg-ember" style={{ width: `${(d.atc / maxLoss) * 100}%`, opacity: 0.4 + (d.atc / maxLoss) * 0.6 }} />
                        </div>
                      </div>
                    </td>
                    <td className="hidden py-2.5 tnum sm:table-cell">{pct(d.be)}</td>
                    <td className="hidden py-2.5 tnum sm:table-cell">{pct(d.ce)}</td>
                    <td className="py-2.5 text-right font-medium tnum">{inr(d.lossRs)}</td>
                    <td className="hidden py-2.5 text-right md:table-cell">
                      <Link href={`/feeders?f=${d.worst}`} className="font-mono text-[12px] text-navy hover:underline">
                        {d.worst}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader
              icon={<AlertTriangle size={17} className="text-ember" />}
              title="Billing below what the model expects"
              subtitle="Actual billing efficiency fell under the 90% conformal range from physics and neighbouring feeders"
            />
            {data.anomalies.length === 0 ? (
              <p className="text-sm text-muted">No feeder is outside its expected range this year.</p>
            ) : (
              <ul className="space-y-2">
                {data.anomalies.map((f) => (
                  <li key={f.code}>
                    <Link href={`/feeders?f=${f.code}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 transition hover:border-navy/30 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[12.5px] font-medium text-ink">{f.code}</p>
                        <p className="text-[11.5px] text-muted">
                          {DIVISION_BY_CODE[f.division].name} · {FEEDER_TYPE_LABEL[f.type]}
                        </p>
                      </div>
                      <div className="text-right text-[12px]">
                        <p className="font-semibold text-bad tnum">{pp(f.gap)}</p>
                        <p className="text-muted tnum">
                          {pct(f.be)} vs {pct(f.expectedRange[0], 0)}–{pct(f.expectedRange[1], 0)}
                        </p>
                      </div>
                      <ArrowRight size={14} className="text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader icon={<Target size={17} />} title="Models vs today's baseline" subtitle={`Model v${data.model.version} · grouped CV on unseen feeders`} />
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { l: "Billed-energy WAPE", m: data.model.wape.toFixed(3), b: data.model.wapeBaseline.toFixed(3), good: data.model.wape < data.model.wapeBaseline },
                { l: "Irregularity macro-F1", m: data.model.f1.toFixed(2), b: data.model.f1Baseline.toFixed(2), good: data.model.f1 > data.model.f1Baseline },
                { l: "₹ per 100 visits", m: inr(data.model.perHundredModel), b: inr(data.model.perHundredToday), good: data.model.perHundredModel > data.model.perHundredToday },
              ].map((x) => (
                <div key={x.l} className="rounded-xl bg-surface-2 p-2.5">
                  <p className="text-[11px] leading-tight text-muted">{x.l}</p>
                  <p className={`mt-1 text-lg font-semibold tnum ${x.good ? "text-good" : "text-bad"}`}>{x.m}</p>
                  <p className="text-[11px] text-muted tnum">today {x.b}</p>
                </div>
              ))}
            </div>
            <Link href="/models" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-navy hover:underline">
              Open model lab <ArrowRight size={13} />
            </Link>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            icon={<TrendingDown size={17} />}
            title="Feeders leaking the most money"
            subtitle="Unbilled energy at tariff plus uncollected dues, latest 12 months"
            action={
              <Link href="/feeders" className="text-[13px] font-medium text-navy hover:underline">
                All feeders →
              </Link>
            }
          />
          <div className="grid grid-cols-1 gap-x-8 gap-y-1 md:grid-cols-2">
            {data.worst.map((f) => (
              <Link key={f.code} href={`/feeders?f=${f.code}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[12.5px] font-medium text-ink">{f.code}</p>
                  <p className="text-[11.5px] text-muted">
                    {FEEDER_TYPE_LABEL[f.type]} · AT&C {pct(f.atc)}
                  </p>
                </div>
                <Sparkline values={f.trend} color="var(--color-ember)" width={70} height={24} />
                <span className="w-16 text-right text-[13px] font-semibold tnum">{inr(f.lossRs)}</span>
              </Link>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader icon={<Route size={17} />} title="Today's enforcement" subtitle="Latest raid plan and field feedback" />
          {data.plan ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[12px] text-muted">{data.plan.id}</span>
                <Badge tone={data.plan.approved === data.plan.packs ? "good" : "warn"}>
                  {data.plan.approved}/{data.plan.packs} packs approved
                </Badge>
              </div>
              <BarList
                items={[
                  { label: "Expected ₹ (live packs)", value: data.plan.expectedRs, color: "var(--color-navy)" },
                  { label: "₹ assessed so far (all field results)", value: data.field.assessedRs, color: "var(--color-good)" },
                ]}
                format={inr}
              />
              <p className="text-[12.5px] text-muted">
                {data.field.results} visits recorded · {pct(data.field.hitRate, 0)} found an irregularity
              </p>
              <Link href="/raid-planner">
                <Button variant="secondary" size="sm" className="w-full">
                  Open raid planner
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-3 text-sm text-muted">
              <p>No raid plan yet. Generate today&apos;s ranked packs, then approve or override each one.</p>
              <Link href="/raid-planner">
                <Button size="sm">Generate a plan</Button>
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
