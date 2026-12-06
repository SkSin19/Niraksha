"use client";

import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { PageIntro } from "@/components/shell";
import { Badge, Button, Card, CardHeader, ErrorBox, PageSkeleton, Segmented, Select } from "@/components/ui";
import { DIVISION_BY_CODE, FEEDER_TYPE_LABEL, monthLabel } from "@/lib/domain";
import { num, pct, shortDate } from "@/lib/format";
import type { EnergyAudit, EnergyAuditRow } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const BAND = {
  LOW: { label: "< 15%", tone: "good" },
  MEDIUM: { label: "15–25%", tone: "warn" },
  HIGH: { label: "25–50%", tone: "bad" },
  VERY_HIGH: { label: "> 50%", tone: "bad" },
} as const;

export default function EnergyAuditPage() {
  const [quarter, setQuarter] = useState<string>("");
  const { data, error, reload } = useApi<EnergyAudit>(`/api/energy-audit${quarter ? `?quarter=${encodeURIComponent(quarter)}` : ""}`);
  const [level, setLevel] = useState<"division" | "feeder">("division");
  const [band, setBand] = useState("ALL");

  const feeders = useMemo(() => (data?.feeders ?? []).filter((f) => band === "ALL" || f.band === band), [data, band]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const bands = (["LOW", "MEDIUM", "HIGH", "VERY_HIGH"] as const).map((b) => ({ b, n: data.feeders.filter((f) => f.band === b).length }));

  return (
    <div className="space-y-5">
      <PageIntro
        eyebrow="Mandatory BEE energy accounting"
        title="Quarterly energy audit, built automatically"
        action={
          <>
            <a href={`/api/energy-audit/csv?quarter=${encodeURIComponent(data.quarter)}`}>
              <Button variant="secondary">
                <Download size={15} /> CSV
              </Button>
            </a>
            <Button onClick={() => window.print()}>
              <Printer size={15} /> Print report
            </Button>
          </>
        }
      >
        Today this report is compiled by hand from billing spreadsheets after month-end. NIRIKSHA builds it from the same masked feeder data: about 3 staff-weeks saved each
        quarter.
      </PageIntro>

      <Card pad={false} className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Select value={data.quarter} onChange={setQuarter} className="md:w-56">
            {data.quarters
              .slice()
              .reverse()
              .map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
          </Select>
          <span className="text-[13px] text-muted">
            {data.months.map((m) => monthLabel(m)).join(" · ")} · generated {shortDate(data.generatedAt)}
          </span>
        </div>
      </Card>

      <div className="print-area space-y-5">
        <Card>
          <div className="flex flex-col gap-1 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-ember">Energy accounting report · {data.quarter}</p>
              <h2 className="mt-1 text-lg font-semibold text-ink">{data.discom.name}</h2>
            </div>
            <p className="text-[12px] text-muted">Feeder-level accounting under BEE regulations · masked feeder codes</p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
            {[
              { l: "Input energy", v: `${num(data.discom.inputMU, 1)} MU` },
              { l: "Billed energy", v: `${num(data.discom.billedMU, 1)} MU` },
              { l: "T&D loss", v: pct(data.discom.tdLoss) },
              { l: "Billed", v: `₹${num(data.discom.billedCr, 1)} cr` },
              { l: "Collected", v: `₹${num(data.discom.collectedCr, 1)} cr` },
              { l: "Collection eff.", v: pct(data.discom.ce) },
              { l: "AT&C loss", v: pct(data.discom.atc) },
            ].map((k) => (
              <div key={k.l}>
                <p className="text-[11.5px] uppercase tracking-wide text-muted">{k.l}</p>
                <p className="mt-0.5 text-lg font-semibold text-ink tnum">{k.v}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {bands.map(({ b, n }) => (
              <Badge key={b} tone={BAND[b].tone}>
                {n} feeders with AT&C {BAND[b].label}
              </Badge>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<FileSpreadsheet size={17} />}
            title={level === "division" ? "Division-wise energy account" : "Feeder-wise energy account"}
            action={
              <div className="no-print flex items-center gap-2">
                {level === "feeder" && (
                  <Select value={band} onChange={setBand} className="h-9 w-40">
                    <option value="ALL">All loss bands</option>
                    {(["LOW", "MEDIUM", "HIGH", "VERY_HIGH"] as const).map((b) => (
                      <option key={b} value={b}>
                        AT&C {BAND[b].label}
                      </option>
                    ))}
                  </Select>
                )}
                <Segmented
                  value={level}
                  onChange={setLevel}
                  options={[
                    { value: "division", label: "Divisions" },
                    { value: "feeder", label: `Feeders (${data.feeders.length})` },
                  ]}
                />
              </div>
            }
          />
          <AuditTable rows={level === "division" ? data.divisions : feeders} feeder={level === "feeder"} />
        </Card>
      </div>
    </div>
  );
}

function AuditTable({ rows, feeder }: { rows: EnergyAuditRow[]; feeder: boolean }) {
  return (
    <div className="max-h-[640px] overflow-auto scroll-thin">
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 bg-surface">
          <tr className="text-right text-[11px] uppercase tracking-wide text-muted">
            <th className="pb-2 text-left font-medium">{feeder ? "Feeder" : "Division"}</th>
            <th className="pb-2 font-medium">Input MU</th>
            <th className="pb-2 font-medium">Billed MU</th>
            <th className="pb-2 font-medium">T&D loss</th>
            <th className="hidden pb-2 font-medium md:table-cell">Billed ₹ cr</th>
            <th className="hidden pb-2 font-medium md:table-cell">Collected ₹ cr</th>
            <th className="pb-2 font-medium">CE</th>
            <th className="pb-2 font-medium">AT&C</th>
            <th className="pb-2 pl-3 text-left font-medium">Band</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line text-right tnum">
              <td className="py-2 text-left">
                <p className={feeder ? "font-mono text-ink" : "font-medium text-ink"}>{r.name}</p>
                {feeder && r.division && (
                  <p className="text-[11px] text-muted">
                    {DIVISION_BY_CODE[r.division].name} · {r.type && FEEDER_TYPE_LABEL[r.type]}
                  </p>
                )}
              </td>
              <td className="py-2">{num(r.inputMU, 2)}</td>
              <td className="py-2">{num(r.billedMU, 2)}</td>
              <td className="py-2">{pct(r.tdLoss)}</td>
              <td className="hidden py-2 md:table-cell">{num(r.billedCr, 2)}</td>
              <td className="hidden py-2 md:table-cell">{num(r.collectedCr, 2)}</td>
              <td className="py-2">{pct(r.ce)}</td>
              <td className="py-2 font-semibold" style={{ color: r.atc > 0.25 ? "var(--color-bad)" : r.atc > 0.15 ? "var(--color-warn)" : "var(--color-good)" }}>
                {pct(r.atc)}
              </td>
              <td className="py-2 pl-3 text-left">
                <Badge tone={BAND[r.band].tone}>{BAND[r.band].label}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
