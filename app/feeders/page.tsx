"use client";

import { ArrowDown, ArrowUp, Download, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useCallback, useMemo, useState } from "react";
import { FeederDetailPanel } from "@/components/feeder-detail";
import { Sparkline, StackBar } from "@/components/charts";
import { PageIntro } from "@/components/shell";
import { Badge, Button, Card, Drawer, Empty, ErrorBox, inputCls, PageSkeleton, Segmented, Select } from "@/components/ui";
import { DIVISIONS, DIVISION_BY_CODE, FEEDER_TYPE_LABEL, FEEDER_TYPES } from "@/lib/domain";
import { inr, mu, pct, pp } from "@/lib/format";
import type { FeederSummary } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type SortKey = "lossRs" | "atc" | "be" | "gap" | "techPct" | "commercialPct" | "inputMWh";

type Sort = { key: SortKey; dir: 1 | -1 };

// first click sorts worst-first: gap and BE are bad when low, the rest when high
const DEFAULT_DIR: Record<SortKey, 1 | -1> = { lossRs: -1, atc: -1, be: 1, gap: 1, techPct: -1, commercialPct: -1, inputMWh: -1 };
type View = "all" | "anomaly" | "tech" | "comm";

function Th({ k, sort, setSort, children, className }: { k: SortKey; sort: Sort; setSort: (fn: (s: Sort) => Sort) => void; children: ReactNode; className?: string }) {
  return (
    <th className={`pb-2.5 font-medium ${className ?? ""}`} aria-sort={sort.key === k ? (sort.dir === -1 ? "descending" : "ascending") : "none"}>
      <button
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : DEFAULT_DIR[k] }))}
        className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink ${sort.key === k ? "text-navy" : ""}`}
      >
        {children}
        {sort.key === k && (sort.dir === -1 ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
      </button>
    </th>
  );
}

export default function FeedersPageWrapper() {
  return (
    <Suspense>
      <FeedersPage />
    </Suspense>
  );
}

function FeedersPage() {
  const { data, error, reload } = useApi<FeederSummary[]>("/api/feeders");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const open = sp.get("f");
  const [division, setDivision] = useState("ALL");
  const [type, setType] = useState("ALL");
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("all");
  // follow ?division= and ?view= links (from the grid twin, command centre and palette)
  const urlKey = `${sp.get("division") ?? ""}|${sp.get("view") ?? ""}`;
  const [seenUrl, setSeenUrl] = useState<string | null>(null);
  if (urlKey !== seenUrl) {
    setSeenUrl(urlKey);
    const d = sp.get("division");
    const v = sp.get("view") as View | null;
    if (d && DIVISION_BY_CODE[d]) setDivision(d);
    if (v && ["all", "anomaly", "tech", "comm"].includes(v)) setView(v);
  }
  const [sort, setSort] = useState<Sort>({ key: "lossRs", dir: -1 });
  const close = useCallback(() => {
    const next = new URLSearchParams(sp.toString());
    next.delete("f");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [router, pathname, sp]);
  const show = (code: string) => {
    const next = new URLSearchParams(sp.toString());
    next.set("f", code);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  const rows = useMemo(() => {
    if (!data) return [];
    const qq = q.trim().toUpperCase();
    return data
      .filter(
        (f) =>
          (division === "ALL" || f.division === division) &&
          (type === "ALL" || f.type === type) &&
          (!qq || f.code.includes(qq)) &&
          (view === "all" ||
            (view === "anomaly" && f.be < f.expectedRange[0]) ||
            (view === "tech" && f.techPct > 0.075) ||
            (view === "comm" && f.commercialPct > 0.12)),
      )
      .sort((a, b) => (a[sort.key] - b[sort.key]) * sort.dir);
  }, [data, division, type, q, view, sort]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;

  const totals = rows.reduce((s, f) => ({ input: s.input + f.inputMWh, billed: s.billed + f.billedMWh, loss: s.loss + f.lossRs }), { input: 0, billed: 0, loss: 0 });
  const anomalyCount = data.filter((f) => f.be < f.expectedRange[0]).length;

  const exportCsv = () => {
    const head = "feeder,division,type,length_km,input_mwh,billed_mwh,be,ce,atc,technical,commercial,collection,expected_be,expected_lo,expected_hi,leakage_rs";
    const lines = rows.map((f) =>
      [f.code, f.division, f.type, f.lengthKm, f.inputMWh.toFixed(1), f.billedMWh.toFixed(1), f.be.toFixed(4), f.ce.toFixed(4), f.atc.toFixed(4), f.techPct.toFixed(4), f.commercialPct.toFixed(4), f.collectionPct.toFixed(4), f.expectedBE.toFixed(4), f.expectedRange[0].toFixed(4), f.expectedRange[1].toFixed(4), Math.round(f.lossRs)].join(","),
    );
    const blob = new Blob([[head, ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `niriksha-feeder-losses${division !== "ALL" ? `-${division}` : ""}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="space-y-5">
      <PageIntro
        eyebrow="Division engineer view"
        title="Feeder loss explorer"
        action={
          <Button variant="secondary" onClick={exportCsv}>
            <Download size={15} /> Export CSV
          </Button>
        }
      >
        Every feeder&apos;s loss split into technical, commercial and collection parts, with what the model expects it to bill. Open a feeder for its waterfall, load curve,
        reasons and remedies.
      </PageIntro>

      <Card pad={false} className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search feeder code, e.g. F-RGD" className={`${inputCls} pl-9`} aria-label="Search feeders" type="search" />
          </div>
          <Select value={division} onChange={setDivision} className="lg:w-48" aria-label="Division">
            <option value="ALL">All divisions</option>
            {DIVISIONS.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select value={type} onChange={setType} className="lg:w-40" aria-label="Feeder type">
            <option value="ALL">All feeder types</option>
            {FEEDER_TYPES.map((t) => (
              <option key={t} value={t}>
                {FEEDER_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: "All" },
              { value: "anomaly", label: `Below range (${anomalyCount})` },
              { value: "tech", label: "High technical" },
              { value: "comm", label: "High commercial" },
            ]}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12.5px] text-muted">
          <span>
            <b className="text-ink tnum">{rows.length}</b> feeders
          </span>
          <span>
            Input <b className="text-ink tnum">{mu(totals.input)}</b>
          </span>
          <span>
            Billing efficiency <b className="text-ink tnum">{totals.input ? pct(totals.billed / totals.input) : "–"}</b>
          </span>
          <span>
            Leakage <b className="text-ink tnum">{inr(totals.loss)}</b>/yr
          </span>
          <span className="ml-auto flex items-center gap-3">
            {[
              ["var(--color-sky)", "Technical"],
              ["var(--color-ember)", "Commercial"],
              ["var(--color-amber)", "Collection"],
            ].map(([c, l]) => (
              <span key={l} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: c }} />
                {l}
              </span>
            ))}
          </span>
        </div>
      </Card>

      {rows.length === 0 ? (
        <Empty
          title="No feeders match these filters"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQ("");
                setDivision("ALL");
                setType("ALL");
                setView("all");
              }}
            >
              Clear filters
            </Button>
          }
        >
          Clear the search or pick another division.
        </Empty>
      ) : (
        <Card pad={false} className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2/70">
                <tr className="text-left text-[11px] text-muted">
                  <th className="px-4 pb-2.5 pt-3 font-medium uppercase tracking-wide">Feeder</th>
                  <Th sort={sort} setSort={setSort} k="inputMWh" className="pt-3 text-right">Input</Th>
                  <Th sort={sort} setSort={setSort} k="atc" className="pl-4 pt-3">AT&C</Th>
                  <th className="pb-2.5 pl-4 pt-3 font-medium uppercase tracking-wide">Loss split</th>
                  <Th sort={sort} setSort={setSort} k="be" className="pt-3 text-right">BE</Th>
                  <Th sort={sort} setSort={setSort} k="gap" className="pl-4 pt-3">vs model</Th>
                  <th className="hidden pb-2.5 pt-3 font-medium uppercase tracking-wide xl:table-cell">12-mo AT&C</th>
                  <Th sort={sort} setSort={setSort} k="lossRs" className="px-4 pt-3 text-right">Leakage</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => {
                  const below = f.be < f.expectedRange[0];
                  return (
                    <tr
                      key={f.code}
                      onClick={() => show(f.code)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          show(f.code);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`Open feeder ${f.code}`}
                      className={`cursor-pointer border-t border-line transition hover:bg-sky-soft/40 focus-visible:bg-sky-soft/60 focus-visible:outline-none ${open === f.code ? "bg-sky-soft/50" : ""}`}
                    >
                      <td className="px-4 py-2.5">
                        <p className="font-mono text-[12.5px] font-medium text-ink">{f.code}</p>
                        <p className="text-[11.5px] text-muted">
                          {DIVISION_BY_CODE[f.division].name} · {FEEDER_TYPE_LABEL[f.type]} · {f.lengthKm} km
                        </p>
                      </td>
                      <td className="py-2.5 text-right tnum">{mu(f.inputMWh)}</td>
                      <td className="py-2.5 pl-4">
                        <span className="font-semibold tnum" style={{ color: f.atc > 0.25 ? "var(--color-bad)" : f.atc > 0.15 ? "var(--color-warn)" : "var(--color-good)" }}>
                          {pct(f.atc)}
                        </span>
                      </td>
                      <td className="w-40 py-2.5 pl-4">
                        <StackBar
                          segments={[
                            { value: f.techPct, color: "var(--color-sky)", label: "Technical" },
                            { value: f.commercialPct, color: "var(--color-ember)", label: "Commercial" },
                            { value: f.collectionPct, color: "var(--color-amber)", label: "Collection" },
                          ]}
                          height={8}
                        />
                        <p className="mt-1 text-[11px] text-muted tnum">
                          {pct(f.techPct, 0)} · {pct(f.commercialPct, 0)} · {pct(f.collectionPct, 0)}
                        </p>
                      </td>
                      <td className="py-2.5 text-right tnum">{pct(f.be)}</td>
                      <td className="py-2.5 pl-4">
                        {below ? (
                          <Badge tone="bad">{pp(f.gap)} below</Badge>
                        ) : f.be > f.expectedRange[1] ? (
                          <Badge tone="good">above range</Badge>
                        ) : (
                          <span className="text-[12px] text-muted">within range</span>
                        )}
                      </td>
                      <td className="hidden py-2.5 xl:table-cell">
                        <Sparkline values={f.trend} color={f.atc > 0.25 ? "var(--color-ember)" : "var(--color-navy)"} width={84} height={22} />
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tnum">{inr(f.lossRs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Drawer open={!!open} onClose={close} label="Feeder detail">
        {open && <FeederDetailPanel key={open} code={open} />}
      </Drawer>
    </div>
  );
}
