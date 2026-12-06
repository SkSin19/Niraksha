"use client";

import { Check, CheckCheck, ChevronDown, Compass, FileText, Info, Loader2, Map as MapIcon, RotateCcw, Route, ShieldAlert, Sparkles, Undo2, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { EvidenceSheet } from "@/components/evidence-sheet";
import { CountUp, Magnetic, useStamp } from "@/components/motion";
import { PageIntro, useOfficer } from "@/components/shell";
import { feederRanks } from "@/components/three/geo";
import { useToast } from "@/components/toast";
import { useFeeders } from "@/lib/feeders-cache";
import { Badge, Button, Card, CardHeader, cx, Empty, ErrorBox, Field, inputCls, Modal, Segmented, Select, Skeleton } from "@/components/ui";
import { CATEGORY_LABEL, DIVISIONS, DIVISION_BY_CODE, FEEDER_TYPE_LABEL, IRR_COLOR, IRR_LABEL } from "@/lib/domain";
import { inr, num, pct, shortDate, todayISO } from "@/lib/format";
import type { Pack, RaidPlan } from "@/lib/types";
import { api, useApi } from "@/lib/use-api";

type PlanListItem = Omit<RaidPlan, "packs"> & { packs: (Omit<Pack, "items"> & { visits: number })[] };

const DeployMap = dynamic(() => import("@/components/three/deploy-map"), { ssr: false, loading: () => <Skeleton className="h-[360px] rounded-none" /> });

export default function RaidPlannerPage() {
  return (
    <Suspense>
      <RaidPlanner />
    </Suspense>
  );
}

function RaidPlanner() {
  const { officer } = useOfficer();
  const sp = useSearchParams();
  const urlDivision = sp.get("division");
  const list = useApi<PlanListItem[]>("/api/plans");
  const [plan, setPlan] = useState<RaidPlan | null>(null);
  const [cfg, setCfg] = useState({ date: todayISO(), division: "ALL", teams: 8, visitsPerTeam: 8, exploreShare: 0.1, objective: "RS" as "RS" | "KWH" });
  // follow ?division= when arriving from a feeder (adjusting state during render, not in an effect)
  const [seenDivision, setSeenDivision] = useState<string | null>(null);
  if (urlDivision !== seenDivision) {
    setSeenDivision(urlDivision);
    if (urlDivision && DIVISION_BY_CODE[urlDivision]) setCfg({ ...cfg, division: urlDivision });
  }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Pack | null>(null);
  const [sheet, setSheet] = useState<Pack | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(true);
  const toast = useToast();
  const feeders = useFeeders();
  const ranks = useMemo(() => feederRanks(feeders ?? []), [feeders]);

  // open the latest plan by default
  useEffect(() => {
    if (!plan && list.data?.length) api<RaidPlan>(`/api/plans/${list.data[0].id}`).then(setPlan).catch(() => {});
  }, [list.data, plan]);

  const generate = async () => {
    setBusy(true);
    setErr(null);
    try {
      const p = await api<RaidPlan>("/api/plans", { body: { ...cfg, officer } });
      setPlan(p);
      setExpanded(p.packs[0]?.id ?? null);
      list.reload();
      toast({
        tone: "success",
        title: `${p.packs.length} raid pack${p.packs.length === 1 ? "" : "s"} ready for review`,
        body: `${inr(p.packs.reduce((t, x) => t + x.expectedRs, 0))} expected · nothing goes to the field until you approve.`,
      });
    } catch (e) {
      setErr((e as Error).message);
      toast({ tone: "error", title: "Could not generate the plan", body: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const act = async (pack: Pack, action: "APPROVE" | "REJECT" | "RESET" | "TOGGLE_ITEM", extra: { note?: string; consumerId?: string } = {}) => {
    if (!plan) return;
    setErr(null);
    try {
      const p = await api<RaidPlan>(`/api/plans/${plan.id}/decision`, { body: { packId: pack.id, action, officer, ...extra } });
      setPlan(p);
      list.reload();
      const msg = {
        APPROVE: { tone: "success" as const, title: `Team ${pack.team} approved`, body: `${pack.feeder} · the squad can print the evidence sheet and go.` },
        REJECT: { tone: "info" as const, title: `Team ${pack.team} rejected`, body: `Reason saved to the audit log: “${extra.note}”` },
        RESET: { tone: "info" as const, title: `Team ${pack.team} re-opened`, body: "You can change its visits again." },
        TOGGLE_ITEM: null,
      }[action];
      if (msg) toast(msg);
    } catch (e) {
      setErr((e as Error).message);
      toast({ tone: "error", title: "Action not saved", body: (e as Error).message });
    }
  };

  const approveAll = async () => {
    if (!plan) return;
    const pending = plan.packs.filter((p) => p.status === "PENDING" && p.items.some((i) => !i.removed));
    setBusy(true);
    let last: RaidPlan | null = null;
    try {
      for (const pk of pending) last = await api<RaidPlan>(`/api/plans/${plan.id}/decision`, { body: { packId: pk.id, action: "APPROVE", officer } });
      if (last) setPlan(last);
      list.reload();
      toast({ tone: "success", title: `${pending.length} packs approved`, body: `Signed as ${officer}. Each approval is in the audit log.` });
    } catch (e) {
      if (last) setPlan(last);
      toast({ tone: "error", title: "Some packs were not approved", body: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const focusPack = (pk: Pack) => {
    setExpanded(pk.id);
    requestAnimationFrame(() => document.getElementById(`pack-${pk.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const totals = useMemo(() => {
    if (!plan) return null;
    const live = plan.packs.filter((p) => p.status !== "REJECTED");
    return {
      visits: live.reduce((s, p) => s + p.items.filter((i) => !i.removed).length, 0),
      exp: live.reduce((s, p) => s + p.expectedRs, 0),
      lo: live.reduce((s, p) => s + p.rangeRs[0], 0),
      hi: live.reduce((s, p) => s + p.rangeRs[1], 0),
      kwh: live.reduce((s, p) => s + p.expectedKWh, 0),
      approved: plan.packs.filter((p) => p.status === "APPROVED").length,
      rejected: plan.packs.filter((p) => p.status === "REJECTED").length,
      explore: plan.packs.filter((p) => p.mode === "EXPLORE").length,
      police: live.filter((p) => p.police).length,
    };
  }, [plan]);

  // mirrors the server: one squad alone always exploits
  const exploreTeams = cfg.exploreShare > 0 && cfg.teams >= 2 ? Math.max(1, Math.round(cfg.teams * cfg.exploreShare)) : 0;
  const pendingCount = plan?.packs.filter((p) => p.status === "PENDING").length ?? 0;

  return (
    <div className="space-y-5">
      <PageIntro eyebrow="Enforcement EE · every morning" title="Daily raid planner">
        Ranked inspection packs by expected ₹ assessment, each with a range and reasons. About 10% of team-days explore areas the old records never covered. Nothing goes
        to the field until an officer approves it.
      </PageIntro>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader icon={<Route size={17} />} title="Plan settings" />
            <div className="space-y-4">
              <Field label="Raid date">
                <input type="date" value={cfg.date} onChange={(e) => setCfg({ ...cfg, date: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Division">
                <Select value={cfg.division} onChange={(v) => setCfg({ ...cfg, division: v })}>
                  <option value="ALL">All 8 divisions</option>
                  {DIVISIONS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Squads available" hint={`${cfg.teams} teams`}>
                <input type="range" min={1} max={20} value={cfg.teams} onChange={(e) => setCfg({ ...cfg, teams: Number(e.target.value) })} className="w-full" />
              </Field>
              <Field label="Visits per squad" hint={`${cfg.visitsPerTeam} visits`}>
                <input type="range" min={4} max={15} value={cfg.visitsPerTeam} onChange={(e) => setCfg({ ...cfg, visitsPerTeam: Number(e.target.value) })} className="w-full" />
              </Field>
              <Field label="Exploration share" hint={cfg.teams < 2 && cfg.exploreShare > 0 ? "needs 2+ squads" : `${Math.round(cfg.exploreShare * 100)}% · ${exploreTeams} team${exploreTeams === 1 ? "" : "s"}`}>
                <input type="range" min={0} max={0.3} step={0.05} value={cfg.exploreShare} onChange={(e) => setCfg({ ...cfg, exploreShare: Number(e.target.value) })} className="w-full" />
              </Field>
              <Field label="Rank by">
                <Segmented
                  value={cfg.objective}
                  onChange={(v) => setCfg({ ...cfg, objective: v })}
                  options={[
                    { value: "RS", label: "₹ assessed" },
                    { value: "KWH", label: "Energy recovered" },
                  ]}
                />
              </Field>
              <Magnetic className="flex w-full" strength={0.12}>
                <Button onClick={generate} disabled={busy} variant="ember" className="w-full shadow-lg shadow-ember/20">
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Generate raid packs
                </Button>
              </Magnetic>
              <p className="text-[11.5px] leading-relaxed text-muted">
                Signed in as <b className="text-ink">{officer}</b>. Your name is recorded on the plan and on every approval or override.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Recent plans" />
            {list.loading && !list.data ? (
              <Skeleton className="h-20" />
            ) : !list.data?.length ? (
              <p className="text-[13px] text-muted">None yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {list.data.slice(0, 8).map((p) => (
                  <li key={p.id}>
                    <button
                      onClick={() =>
                        api<RaidPlan>(`/api/plans/${p.id}`)
                          .then(setPlan)
                          .catch((e: Error) => toast({ tone: "error", title: "Could not open the plan", body: e.message }))
                      }
                      className={cx("w-full rounded-xl border px-3 py-2 text-left transition", plan?.id === p.id ? "border-navy/40 bg-navy/5" : "border-line hover:bg-surface-2")}
                    >
                      <p className="font-mono text-[11.5px] text-ink">{p.id}</p>
                      <p className="text-[11.5px] text-muted">
                        {p.packs.length} packs · {p.packs.filter((k) => k.status === "APPROVED").length} approved · {shortDate(p.createdAt)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {err && <ErrorBox error={err} />}
          {!plan ? (
            <Empty icon={<Route size={22} />} title="No plan open" action={<Button onClick={generate}>Generate raid packs</Button>}>
              Pick the date, division and squads, then generate. Each squad gets one feeder area, with visits ordered by DT so the route stays short.
            </Empty>
          ) : (
            <>
              <Card className="scan-beam relative overflow-hidden bg-gradient-to-br from-hero to-hero-2 text-white" pad={false}>
                <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="font-mono text-[12px] text-white/60">{plan.id}</p>
                    <p className="mt-0.5 text-lg font-semibold">
                      {plan.division === "ALL" ? "All divisions" : DIVISION_BY_CODE[plan.division].name} · {plan.date}
                    </p>
                    <p className="text-[12.5px] text-white/65">
                      {plan.packs.length} packs · ranked by {plan.objective === "RS" ? "₹ assessed" : "energy recovered"} · model v{plan.modelVersion}
                    </p>
                  </div>
                  {totals && (
                    <div className="grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-4">
                      {[
                        { l: "Expected ₹", v: <CountUp value={totals.exp} format={inr} />, s: `${inr(totals.lo)}–${inr(totals.hi)}` },
                        { l: "Visits", v: <CountUp value={totals.visits} format={(v) => num(Math.round(v))} />, s: `${num(totals.kwh)} kWh/yr` },
                        { l: "Approved", v: `${totals.approved}/${plan.packs.length}`, s: `${totals.rejected} rejected` },
                        { l: "Explore · police", v: `${totals.explore} · ${totals.police}`, s: "packs" },
                      ].map((k) => (
                        <div key={k.l}>
                          <p className="text-[11px] uppercase tracking-wide text-white/55">{k.l}</p>
                          <p className="text-xl font-semibold tnum">{k.v}</p>
                          <p className="text-[11px] text-white/55 tnum">{k.s}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-5 py-3">
                  <button onClick={() => setShowMap((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-[12.5px] font-medium hover:bg-white/15" aria-pressed={showMap}>
                    <MapIcon size={14} /> {showMap ? "Hide" : "Show"} deployment map
                  </button>
                  {pendingCount > 0 && (
                    <button onClick={approveAll} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12.5px] font-semibold text-hero hover:bg-white/90 disabled:opacity-60">
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCheck size={14} />} Approve all {pendingCount} pending
                    </button>
                  )}
                  <span className="ml-auto text-[11.5px] text-white/55">Approving signs each pack as {officer}</span>
                </div>
              </Card>

              {plan.note && (
                <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-ink" role="status">
                  <Info size={16} className="mt-0.5 shrink-0 text-warn" /> {plan.note}
                </div>
              )}

              {showMap && (
                <Card pad={false} className="overflow-hidden">
                  <DeployMap packs={plan.packs} ranks={ranks} onOpen={focusPack} />
                </Card>
              )}

              <div className="space-y-3">
                {plan.packs.map((pk) => (
                  <PackCard
                    key={pk.id}
                    pack={pk}
                    open={expanded === pk.id}
                    onToggle={() => setExpanded(expanded === pk.id ? null : pk.id)}
                    onApprove={() => act(pk, "APPROVE")}
                    onReject={() => setRejecting(pk)}
                    onReset={() => act(pk, "RESET")}
                    onToggleItem={(id) => act(pk, "TOGGLE_ITEM", { consumerId: id })}
                    onSheet={() => setSheet(pk)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <RejectModal
        key={rejecting?.id ?? "none"}
        pack={rejecting}
        onClose={() => setRejecting(null)}
        onConfirm={(note) => {
          if (rejecting) act(rejecting, "REJECT", { note });
          setRejecting(null);
        }}
      />
      {plan && <EvidenceSheet plan={plan} pack={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

function PackCard({
  pack,
  open,
  onToggle,
  onApprove,
  onReject,
  onReset,
  onToggleItem,
  onSheet,
}: {
  pack: Pack;
  open: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onReject: () => void;
  onReset: () => void;
  onToggleItem: (id: string) => void;
  onSheet: () => void;
}) {
  const live = pack.items.filter((i) => !i.removed);
  const done = pack.items.filter((i) => i.result).length;
  const stamp = useStamp<HTMLSpanElement>(pack.status);
  return (
    <div id={`pack-${pack.id}`} className="scroll-mt-24">
    <Card pad={false} className={cx("overflow-hidden transition", pack.status === "REJECTED" && "opacity-60", pack.status === "APPROVED" && "ring-1 ring-good/30", open && "ring-1 ring-navy/30")}>
      <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <button onClick={onToggle} className="flex flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <span
            className={cx(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold",
              pack.mode === "EXPLORE" ? "bg-sky-soft text-sky-ink" : "bg-navy/10 text-navy",
            )}
          >
            T{pack.team}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[13px] font-semibold text-ink">{pack.feeder}</span>
              <span className="text-[12px] text-muted">
                {DIVISION_BY_CODE[pack.division].name} · {FEEDER_TYPE_LABEL[pack.type]}
              </span>
              {pack.mode === "EXPLORE" && (
                <Badge tone="sky">
                  <Compass size={11} /> Explore
                </Badge>
              )}
              {pack.police && (
                <Badge tone="bad">
                  <ShieldAlert size={11} /> Police support
                </Badge>
              )}
              <span ref={stamp} className="inline-flex">
                {pack.status === "APPROVED" && (
                  <Badge tone="good">
                    <Check size={11} /> Approved{done ? ` · ${done}/${live.length} visited` : ""}
                  </Badge>
                )}
                {pack.status === "REJECTED" && <Badge tone="bad">Rejected</Badge>}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-muted">{pack.why}</p>
          </div>
          <div className="hidden text-right sm:block">
            <p className="text-[15px] font-semibold text-ink tnum">{inr(pack.expectedRs)}</p>
            <p className="text-[11px] text-muted tnum">
              {inr(pack.rangeRs[0])}–{inr(pack.rangeRs[1])} · {live.length} visits
            </p>
          </div>
          <ChevronDown size={18} className={cx("shrink-0 text-muted transition", open && "rotate-180")} />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" variant="secondary" onClick={onSheet} title="Evidence sheet">
            <FileText size={14} /> Sheet
          </Button>
          {pack.status === "PENDING" ? (
            <>
              <Button size="sm" variant="danger" onClick={onReject}>
                <X size={14} /> Reject
              </Button>
              <Button size="sm" onClick={onApprove} disabled={!live.length} title={live.length ? "Approve this pack" : "Restore a visit first"}>
                <Check size={14} /> Approve
              </Button>
            </>
          ) : (
            !done && (
              <Button size="sm" variant="ghost" onClick={onReset}>
                <RotateCcw size={14} /> Re-open
              </Button>
            )
          )}
        </div>
      </div>
      {pack.status !== "PENDING" && pack.officer && (
        <div className="border-t border-line bg-surface-2/60 px-4 py-2 text-[12px] text-muted">
          {pack.status === "APPROVED" ? "Approved" : "Rejected"} by <b className="text-ink">{pack.officer}</b>
          {pack.decidedAt && ` · ${shortDate(pack.decidedAt)}`}
          {pack.note && <> · &ldquo;{pack.note}&rdquo;</>}
        </div>
      )}
      {open && (
        <div className="border-t border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2/70">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                  <th className="px-4 py-2 font-medium">Consumer</th>
                  <th className="py-2 font-medium">Likely finding</th>
                  <th className="py-2 text-right font-medium">Expected ₹</th>
                  <th className="hidden py-2 pl-4 font-medium lg:table-cell">Reasons</th>
                  <th className="px-4 py-2 text-right font-medium">Override</th>
                </tr>
              </thead>
              <tbody>
                {pack.items.map((it) => {
                  const s = it.score;
                  return (
                    <tr key={s.id} className={cx("border-t border-line align-top", it.removed && "bg-surface-2 text-muted line-through decoration-faint")}>
                      <td className="px-4 py-2.5">
                        <p className="font-mono text-[12.5px] text-ink">{s.id}</p>
                        <p className="text-[11.5px] text-muted no-underline">
                          {s.dt} · {CATEGORY_LABEL[s.category]} · {s.sanctionedKW} kW
                        </p>
                      </td>
                      <td className="py-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ background: IRR_COLOR[s.topClass] }} />
                          {IRR_LABEL[s.topClass]}
                        </span>
                        <p className="text-[11.5px] text-muted" title="Model probabilities come from past inspection records, which lean towards already-suspected areas. Use them to rank visits, not as proof.">
                          {pct(s.proba[s.topClass], 0)} this finding · {pct(s.pIrregular, 0)} any
                        </p>
                      </td>
                      <td className="py-2.5 text-right">
                        <p className="font-semibold tnum">{inr(s.expectedRs)}</p>
                        <p className="text-[11px] text-muted tnum">
                          {inr(s.rangeRs[0])}–{inr(s.rangeRs[1])}
                        </p>
                      </td>
                      <td className="hidden max-w-[340px] py-2.5 pl-4 lg:table-cell">
                        <ul className="space-y-0.5 text-[12px] text-muted">
                          {s.reasons
                            .filter((r) => r.impact > 0)
                            .slice(0, 3)
                            .map((r) => (
                              <li key={r.text} className="flex gap-1.5">
                                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ember" />
                                {r.text}
                              </li>
                            ))}
                        </ul>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {it.result ? (
                          <Badge tone={it.result.result === "NOIRR" ? "neutral" : "good"}>{it.result.result === "NOIRR" ? "No irregularity" : inr(it.result.assessedRs)}</Badge>
                        ) : pack.status === "PENDING" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onToggleItem(s.id)}
                            disabled={!it.removed && live.length <= 1}
                            title={!it.removed && live.length <= 1 ? "A pack needs at least one visit; reject it instead" : undefined}
                          >
                            {it.removed ? (
                              <>
                                <Undo2 size={13} /> Restore
                              </>
                            ) : (
                              <>
                                <X size={13} /> Drop
                              </>
                            )}
                          </Button>
                        ) : (
                          <span className="text-[12px] text-muted">{it.removed ? "dropped" : "—"}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
    </div>
  );
}

function RejectModal({ pack, onClose, onConfirm }: { pack: Pack | null; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState("");
  const presets = ["Law-and-order situation, no police available", "Area inspected recently by another squad", "Local knowledge: consumers are genuine", "Route not reachable (flooding / road)"];
  return (
    <Modal open={!!pack} onClose={onClose} title={`Reject pack · Team ${pack?.team ?? ""}`}>
      <div className="space-y-3 p-5">
        <p className="text-[13px] text-muted">The reason is stored in the audit log and fed back into training, so the model learns from officer overrides.</p>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button key={p} onClick={() => setNote(p)} className={cx("rounded-full border px-2.5 py-1 text-[12px]", note === p ? "border-navy bg-navy/5 text-navy" : "border-line text-muted hover:text-ink")}>
              {p}
            </button>
          ))}
        </div>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Reason for rejecting" className={`${inputCls} h-auto py-2`} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!note.trim()} onClick={() => onConfirm(note.trim())}>
            Reject pack
          </Button>
        </div>
      </div>
    </Modal>
  );
}
