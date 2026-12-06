"use client";

import { Printer } from "lucide-react";
import { Sparkline } from "@/components/charts";
import { Button, Modal } from "@/components/ui";
import { CATEGORY_LABEL, DIVISION_BY_CODE, FEEDER_TYPE_LABEL, IRR_CLASSES, IRR_COLOR, IRR_LABEL, METER_LABEL } from "@/lib/domain";
import { inr, inrFull, pct } from "@/lib/format";
import type { Pack, RaidPlan } from "@/lib/types";

export function EvidenceSheet({ plan, pack, onClose }: { plan: RaidPlan; pack: Pack | null; onClose: () => void }) {
  if (!pack) return null;
  const live = pack.items.filter((i) => !i.removed);
  return (
    <Modal open={!!pack} onClose={onClose} title={`Evidence sheet · Team ${pack.team}`} width="max-w-4xl">
      <div className="no-print flex items-center justify-between border-b border-line bg-surface-2 px-5 py-2.5 text-[12.5px] text-muted">
        <span>Print or save as PDF for the squad. Leads only: not proof of an offence.</span>
        <Button size="sm" onClick={() => window.print()}>
          <Printer size={14} /> Print
        </Button>
      </div>
      <div className="print-area max-h-[75vh] overflow-y-auto bg-surface p-6 scroll-thin">
        <div className="flex items-start justify-between border-b-2 border-navy pb-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ember">NIRIKSHA · inspection evidence sheet</p>
            <h2 className="mt-0.5 text-lg font-semibold text-ink">
              Team {pack.team} · {pack.feeder} · {DIVISION_BY_CODE[pack.division].name}
            </h2>
            <p className="text-[12px] text-muted">
              {FEEDER_TYPE_LABEL[pack.type]} feeder · {pack.mode === "EXPLORE" ? "Exploration pack" : "Ranked pack"} · plan {plan.id} · date {plan.date} · model v{plan.modelVersion}
            </p>
          </div>
          <div className="text-right text-[12px]">
            <p className="text-muted">Expected assessment</p>
            <p className="text-lg font-semibold text-ink tnum">{inr(pack.expectedRs)}</p>
            <p className="text-muted tnum">
              range {inr(pack.rangeRs[0])}–{inr(pack.rangeRs[1])}
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
          <div className="rounded-lg bg-surface-2 p-2.5">
            <p className="text-muted">Approved by</p>
            <p className="font-medium text-ink">{pack.officer ?? "— pending approval —"}</p>
          </div>
          <div className="rounded-lg bg-surface-2 p-2.5">
            <p className="text-muted">Visits</p>
            <p className="font-medium text-ink">{live.length} consumers, ordered by DT for routing</p>
          </div>
          <div className={`rounded-lg p-2.5 ${pack.police ? "bg-bad-soft" : "bg-surface-2"}`}>
            <p className="text-muted">Safety</p>
            <p className={`font-medium ${pack.police ? "text-bad" : "text-ink"}`}>{pack.police ? "Police support advised (de-hooking area)" : "Standard squad"}</p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {live.map((it, i) => {
            const s = it.score;
            const probs = IRR_CLASSES.filter((k) => k !== "NOIRR")
              .map((k) => ({ k, p: s.proba[k] }))
              .sort((a, b) => b.p - a.p)
              .slice(0, 3);
            return (
              <div key={s.id} className="break-inside-avoid rounded-xl border border-line p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-ink">
                      {i + 1}. <span className="font-mono">{s.id}</span>
                      <span className="ml-2 font-normal text-muted">
                        {s.dt} · {CATEGORY_LABEL[s.category]} · {s.sanctionedKW} kW sanctioned · {METER_LABEL[s.meter]} meter
                      </span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      Last inspected: {s.monthsSinceInspected === null ? "never on record" : `${s.monthsSinceInspected} months ago`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-semibold tnum">{inrFull(s.expectedRs)}</p>
                    <p className="text-[11px] text-muted tnum">
                      80% range {inr(s.rangeRs[0])}–{inr(s.rangeRs[1])}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">Why this consumer</p>
                    <ul className="space-y-0.5 text-[12px] text-ink">
                      {s.reasons
                        .filter((r) => r.impact > 0)
                        .slice(0, 4)
                        .map((r) => (
                          <li key={r.text}>• {r.text}</li>
                        ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">What the squad may find</p>
                    {probs.map((p) => (
                      <div key={p.k} className="flex items-center gap-2 text-[12px]">
                        <span className="h-2 w-2 rounded-full" style={{ background: IRR_COLOR[p.k] }} />
                        <span className="flex-1">{IRR_LABEL[p.k]}</span>
                        <span className="tnum">{pct(p.p, 0)}</span>
                      </div>
                    ))}
                    <p className="mt-0.5 text-[11px] text-muted">No irregularity: {pct(s.proba.NOIRR, 0)}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">Billed kWh, last 12 months</p>
                    <Sparkline values={s.kwh12} color="var(--color-navy)" width={180} height={36} />
                    <p className="text-[11px] text-muted tnum">
                      avg {Math.round(s.kwh12.reduce((a, b) => a + b, 0) / 12)} kWh/month
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-dashed border-line pt-2 text-[11px] text-muted">
                  <span>Found: ☐ Hooking ☐ Bypass ☐ Tamper ☐ UAL ☐ Misuse ☐ Faulty meter ☐ None</span>
                  <span>Connected load found: ______ kW</span>
                  <span>Assessed ₹: __________ Sign: ________</span>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
          This sheet ranks <b>leads</b> from a statistical model on masked data. It is not evidence of an offence and carries no automatic penalty. Assessment follows the
          Electricity Act 2003 (s.126/s.135) and OERC procedure, decided by the authorised officer on site. Record what you actually find, including &ldquo;no
          irregularity&rdquo;: field results retrain the model.
        </p>
      </div>
    </Modal>
  );
}
