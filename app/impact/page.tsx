"use client";

import { Building2, Clock, Coins, Flag, IndianRupee, Server, ShieldCheck, Users, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { CountUp } from "@/components/motion";
import { PageIntro } from "@/components/shell";
import { Badge, Button, Card, CardHeader, Field, Stat } from "@/components/ui";
import { num, pct } from "@/lib/format";
import type { ModelsPayload } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const DEFAULTS = { inputMU: 10000, atcPP: 0.1, tariff: 5, assessBaseCr: 28, uplift: 0.1, setupCr: 1.5, runCr: 1, mvpShare: 0.24 / 7.8 };

function irr(flows: number[]): number | null {
  const npv = (r: number) => flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
  let lo = -0.99;
  let hi = 20;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export default function ImpactPage() {
  const models = useApi<ModelsPayload>("/api/models");
  const [a, setA] = useState(DEFAULTS);
  const set = (k: keyof typeof DEFAULTS) => (e: React.ChangeEvent<HTMLInputElement>) => setA({ ...a, [k]: Number(e.target.value) });

  const calc = useMemo(() => {
    const atcSaving = a.inputMU * (a.atcPP / 100) * 1e6 * a.tariff / 1e7; // ₹ cr
    const assessSaving = a.assessBaseCr * a.uplift;
    const full = atcSaving + assessSaving;
    const ramp = [a.mvpShare, 0.3, 0.6, 1];
    const cost = [a.setupCr, a.runCr, a.runCr, a.runCr];
    const saving = ramp.map((r) => full * r);
    const net = saving.map((s, i) => s - cost[i]);
    const roi = net.reduce((s, v) => s + v, 0) / cost.reduce((s, v) => s + v, 0);
    let cum = net[0];
    let payback: number | null = null;
    for (let y = 1; y < net.length; y++) {
      if (cum < 0 && cum + net[y] >= 0) {
        payback = (y - 1 + -cum / net[y]) * 12;
        break;
      }
      cum += net[y];
    }
    if (net[0] >= 0) payback = 0;
    return { atcSaving, assessSaving, full, cost, saving, net, roi, irr: irr(net), payback, mwh: a.inputMU * (a.atcPP / 100) * 1000 };
  }, [a]);

  const validated = models.data ? models.data.metrics.field.perHundredModel / models.data.metrics.field.perHundredToday - 1 : null;
  const maxBar = Math.max(...calc.saving, ...calc.cost);
  const cols = ["MVP + setup", "Year 1", "Year 2", "Year 3"];

  return (
    <div className="space-y-5">
      <PageIntro eyebrow="Impact and commercial viability" title="Business case">
        Conservative assumptions from the concept note: 10% more ₹ assessed per inspection plus 0.1 pp lower AT&C loss, for one DISCOM. Move the sliders to test your own.
      </PageIntro>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Stat label="Money · ₹ per year, one DISCOM" value={`₹${calc.full.toFixed(1)} crore`} icon={<IndianRupee size={18} />} sub={`₹${calc.atcSaving.toFixed(1)} cr from ${a.atcPP} pp AT&C + ₹${calc.assessSaving.toFixed(1)} cr more assessed`} tone="good" />
        <Stat label="Energy · MWh per year" value={`${num(calc.mwh)} MWh`} icon={<Zap size={18} />} sub={`${a.atcPP} pp of ~${num(a.inputMU)} MU input moved from lost to billed`} />
        <Stat label="Time · hours per week" value="≈115 hours" icon={<Clock size={18} />} sub="BEE energy-audit reports and inspection lists built automatically: ~3 staff" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader icon={<Coins size={17} />} title="Assumptions" action={<Button size="sm" variant="ghost" onClick={() => setA(DEFAULTS)}>Reset</Button>} />
          <div className="space-y-4">
            <Field label="DISCOM input energy" hint={`${num(a.inputMU)} MU/yr`}>
              <input type="range" min={3000} max={20000} step={500} value={a.inputMU} onChange={set("inputMU")} className="w-full" />
            </Field>
            <Field label="AT&C reduction" hint={`${a.atcPP.toFixed(2)} pp`}>
              <input type="range" min={0} max={1} step={0.05} value={a.atcPP} onChange={set("atcPP")} className="w-full" />
            </Field>
            <Field label="Average realisation" hint={`₹${a.tariff.toFixed(1)}/kWh`}>
              <input type="range" min={3} max={8} step={0.1} value={a.tariff} onChange={set("tariff")} className="w-full" />
            </Field>
            <Field label="Enforcement assessment today" hint={`₹${a.assessBaseCr} cr/yr`}>
              <input type="range" min={5} max={80} step={1} value={a.assessBaseCr} onChange={set("assessBaseCr")} className="w-full" />
            </Field>
            <Field label="More ₹ assessed per inspection" hint={pct(a.uplift, 0)}>
              <input type="range" min={0} max={0.6} step={0.01} value={a.uplift} onChange={set("uplift")} className="w-full" />
            </Field>
            {validated !== null && (
              <div className="rounded-xl bg-sky-soft p-3 text-[12.5px] text-sky-ink">
                This pilot&apos;s grouped-CV validation shows <b>+{pct(validated, 0)}</b> ₹ per inspection against today&apos;s order. The concept note conservatively uses 10%.
                <button className="mt-1 block font-medium text-navy underline" onClick={() => setA({ ...a, uplift: Math.min(0.6, Math.round(validated * 0.5 * 100) / 100) })}>
                  Use half of the validated uplift ({pct(Math.min(0.6, validated * 0.5), 0)})
                </button>
              </div>
            )}
            <Field label="MVP + DISCOM-wide setup" hint={`₹${a.setupCr.toFixed(2)} cr`}>
              <input type="range" min={0.5} max={4} step={0.1} value={a.setupCr} onChange={set("setupCr")} className="w-full" />
            </Field>
            <Field label="Running cost" hint={`₹${a.runCr.toFixed(2)} cr/yr`}>
              <input type="range" min={0.3} max={3} step={0.1} value={a.runCr} onChange={set("runCr")} className="w-full" />
            </Field>
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="bg-navy text-on-accent">
              <p className="text-[12px] uppercase tracking-wide text-white/60">ROI over 3 years</p>
              <p className="mt-1 text-3xl font-semibold tnum"><CountUp value={calc.roi} format={(v) => pct(v, 0)} duration={0.6} /></p>
              <p className="text-[12px] text-white/60">net cash ÷ total cost</p>
            </Card>
            <Card className="bg-navy text-on-accent">
              <p className="text-[12px] uppercase tracking-wide text-white/60">IRR</p>
              <p className="mt-1 text-3xl font-semibold tnum">{calc.irr === null ? "n/a" : <CountUp value={calc.irr} format={(v) => pct(v, 0)} duration={0.6} />}</p>
              <p className="text-[12px] text-white/60">on the 4 annual net flows</p>
            </Card>
            <Card className="bg-navy text-on-accent">
              <p className="text-[12px] uppercase tracking-wide text-white/60">Payback</p>
              <p className="mt-1 text-3xl font-semibold tnum">{calc.payback === null ? "> 3 yrs" : `≈${Math.round(calc.payback)} mo`}</p>
              <p className="text-[12px] text-white/60">after rollout</p>
            </Card>
          </div>

          <Card>
            <CardHeader title="Simple cash-flow view" subtitle="₹ crore, rough. Savings ramp 30 / 60 / 100% as divisions come on." />
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] tnum">
                <thead>
                  <tr className="bg-hero text-left text-white">
                    <th className="rounded-l-lg px-3 py-2 font-medium">₹ crore</th>
                    {cols.map((c, i) => (
                      <th key={c} className={`px-3 py-2 text-right font-medium ${i === cols.length - 1 ? "rounded-r-lg" : ""}`}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    { l: "Cost", v: calc.cost },
                    { l: "Saving", v: calc.saving },
                    { l: "Net cash flow", v: calc.net, bold: true },
                  ].map((r) => (
                    <tr key={r.l} className="border-b border-line">
                      <td className="px-3 py-2.5 text-muted">{r.l}</td>
                      {r.v.map((v, i) => (
                        <td key={i} className={`px-3 py-2.5 text-right ${r.bold ? "font-semibold" : ""} ${r.bold && v < 0 ? "text-bad" : ""}`}>
                          {v < 0 ? "−" : ""}
                          {Math.abs(v).toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <svg viewBox="0 0 640 170" className="mt-4 w-full">
              {cols.map((c, i) => {
                const x = 40 + i * 150;
                const hS = (calc.saving[i] / maxBar) * 120;
                const hC = (calc.cost[i] / maxBar) * 120;
                return (
                  <g key={c}>
                    <rect x={x} y={140 - hC} width="36" height={hC} rx="5" fill="var(--color-faint)" />
                    <rect x={x + 42} y={140 - hS} width="36" height={hS} rx="5" fill="var(--color-good)" />
                    <text x={x + 39} y={160} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
                      {c}
                    </text>
                  </g>
                );
              })}
              <line x1="30" x2="630" y1="140" y2="140" stroke="var(--color-line)" />
              <g fontSize="11" fill="var(--color-muted)">
                <rect x="470" y="6" width="10" height="10" rx="2" fill="var(--color-faint)" />
                <text x="485" y="15">Cost</text>
                <rect x="530" y="6" width="10" height="10" rx="2" fill="var(--color-good)" />
                <text x="545" y="15">Saving</text>
              </g>
            </svg>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader icon={<Users size={17} />} title="Who uses it daily" />
          <p className="text-[13px] leading-relaxed text-ink">
            <b>Enforcement EE</b> picks the day&apos;s raid packs each morning. <b>Division EE</b> reviews the worst feeders and remedies weekly.
          </p>
        </Card>
        <Card>
          <CardHeader icon={<Server size={17} />} title="Cost to run" />
          <p className="text-[13px] leading-relaxed text-ink">
            One 8-core CPU server, 2 analysts, support. <b>≈₹1 crore/yr per DISCOM</b> (rough). This app trains all models in ~12 s on one core.
          </p>
        </Card>
        <Card>
          <CardHeader icon={<Building2 size={17} />} title="Who pays and why" />
          <p className="text-[13px] leading-relaxed text-ink">
            The DISCOM (commercial and enforcement budget). On-premise subscription <b>≈₹60 lakh per DISCOM a year</b>, or a share of extra realised assessment. BEE energy
            accounting is mandatory anyway.
          </p>
        </Card>
        <Card className="bg-sky-soft/60">
          <CardHeader icon={<ShieldCheck size={17} />} title="Safe data, explainable decisions" />
          <p className="text-[13px] leading-relaxed text-ink">
            Runs on-premise on masked IDs. Every number shows a range and reasons. <b>An officer approves every list</b>; no automatic penalties.
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader icon={<Flag size={17} />} title="Pilot to state" subtitle="Same code at every step; each stage gates on measured results" />
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-4">
          {[
            { t: "MVP · 3 months", d: "One division (50–100 feeders) against a control division. Loss waterfall, raid planner, evidence sheets. ≈₹30 lakh.", b: "A/B tested" },
            { t: "DISCOM rollout", d: "All ~1,300 feeders of one DISCOM. ₹1.2 cr setup, integration with billing and the enforcement register.", b: "Year 1 · 30%" },
            { t: "Scale and tune", d: "Smart-meter (RDSS) data replaces sampled consumers; officers' overrides retrain monthly.", b: "Year 2 · 60%" },
            { t: "All 4 Odisha DISCOMs", d: "TPCODL, TPSODL, TPWODL and TPNODL on the same code and masked schema.", b: "Year 3 · 100%" },
          ].map((s, i) => (
            <li key={s.t} className="relative rounded-xl border border-line p-4">
              <span className="absolute -top-2.5 left-4 rounded-full bg-ember px-2 text-[11px] font-semibold text-white">{i + 1}</span>
              <p className="font-medium text-ink">{s.t}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{s.d}</p>
              <Badge tone="navy" className="mt-2">
                {s.b}
              </Badge>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
