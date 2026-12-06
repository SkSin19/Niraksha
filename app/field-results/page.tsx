"use client";

import { BrainCircuit, ClipboardCheck, Dices, History, Loader2, RefreshCw, Save } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CountUp } from "@/components/motion";
import { PageIntro, TRAINING_EVENT, type TrainingStatus, useOfficer } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, inputCls, PageSkeleton, Select, Stat } from "@/components/ui";
import { CATEGORY_LABEL, DIVISION_BY_CODE, IRR_CLASSES, IRR_COLOR, IRR_LABEL, type IrrClass } from "@/lib/domain";
import { inr, pct, shortDate } from "@/lib/format";
import type { AuditEntry, FieldResult, ModelsPayload, Pack, RaidPlan } from "@/lib/types";
import { api, useApi } from "@/lib/use-api";

export default function FieldResultsPage() {
  const { officer } = useOfficer();
  const results = useApi<{ results: FieldResult[]; pending: number }>("/api/field-results");
  const models = useApi<ModelsPayload>("/api/models");
  const audit = useApi<AuditEntry[]>("/api/audit-log");
  const planList = useApi<RaidPlan[]>("/api/plans?full=1");
  const plans = planList.data;
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<TrainingStatus | null>(null);
  const toast = useToast();

  // while retraining, follow real progress from /api/status; reload everything when it lands
  const training = models.data?.status === "training";
  const reloadModels = models.reload;
  const reloadAudit = audit.reload;
  const reloadResults = results.reload;
  const reloadPlans = planList.reload;
  const version = models.data?.version;
  useEffect(() => {
    if (!training) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const st = await api<TrainingStatus>("/api/status");
        if (!alive) return;
        setProgress(st);
        if (st.phase === "retrain") {
          timer = setTimeout(poll, 700);
          return;
        }
        reloadModels();
        reloadAudit();
        reloadResults();
        reloadPlans();
        if (st.phase === "error") toast({ tone: "error", title: "Retraining failed", body: st.error });
        else toast({ tone: "success", title: `Model v${(version ?? 0) + 1} is live`, body: "Scores, raid packs and the model lab now use the new version." });
      } catch {
        if (alive) timer = setTimeout(poll, 1500);
      }
    };
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [training, reloadModels, reloadAudit, reloadResults, reloadPlans, toast, version]);

  const refreshAll = () => {
    results.reload();
    planList.reload();
    audit.reload();
    models.reload();
  };

  const record = async (plan: RaidPlan, pack: Pack, body: Record<string, unknown>) => {
    setErr(null);
    setBusy(pack.id + (body.consumerId ?? ""));
    try {
      const out = await api<FieldResult[]>("/api/field-results", { body: { planId: plan.id, packId: pack.id, officer, ...body } });
      refreshAll();
      const found = out.filter((r) => r.result !== "NOIRR");
      toast({
        tone: "success",
        title: body.simulate ? `Field day simulated: ${out.length} visits` : `Visit ${out[0]?.consumer} recorded`,
        body: `${found.length} irregularit${found.length === 1 ? "y" : "ies"} found · ${inr(out.reduce((t, r) => t + r.assessedRs, 0))} assessed. Retrain to teach the model.`,
      });
    } catch (e) {
      setErr((e as Error).message);
      toast({ tone: "error", title: "Result not saved", body: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const retrain = async () => {
    setErr(null);
    try {
      await api("/api/models/retrain", { body: { officer } });
      setProgress({ phase: "retrain", pct: 0.01, step: "Starting" });
      window.dispatchEvent(new Event(TRAINING_EVENT));
      setTimeout(() => models.reload(), 300);
      toast({ tone: "info", title: `Retraining v${(models.data?.version ?? 0) + 1}`, body: "Takes about 15 seconds. You can keep working; the app stays live." });
    } catch (e) {
      setErr((e as Error).message);
      toast({ tone: "error", title: "Could not start retraining", body: (e as Error).message });
    }
  };

  const open = useMemo(
    () => (plans ?? []).flatMap((p) => p.packs.filter((k) => k.status === "APPROVED" && k.items.some((i) => !i.removed && !i.result)).map((k) => ({ plan: p, pack: k }))),
    [plans],
  );

  if (results.error) return <ErrorBox error={results.error} onRetry={results.reload} />;
  if (!results.data || !models.data || !plans) return <PageSkeleton />;

  const rs = results.data.results;
  const hit = rs.filter((r) => r.result !== "NOIRR");
  const assessed = rs.reduce((s, r) => s + r.assessedRs, 0);
  const expected = rs.reduce((s, r) => s + r.expectedRs, 0);
  const exactly = rs.filter((r) => r.result === r.predicted).length;
  const byMode = (m: FieldResult["mode"]) => {
    const x = rs.filter((r) => r.mode === m);
    return { n: x.length, perVisit: x.length ? x.reduce((s, r) => s + r.assessedRs, 0) / x.length : 0, hit: x.length ? x.filter((r) => r.result !== "NOIRR").length / x.length : 0 };
  };
  const exploit = byMode("EXPLOIT");
  const explore = byMode("EXPLORE");

  return (
    <div className="space-y-5">
      <PageIntro eyebrow="Closing the loop" title="Field results and retraining">
        Squads record what each visit actually found, including &ldquo;no irregularity&rdquo;. Results and officer overrides flow back to retrain the models, which
        corrects the bias towards areas that were already suspected.
      </PageIntro>

      {err && <ErrorBox error={err} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Visits recorded" value={<CountUp value={rs.length} format={(v) => String(Math.round(v))} />} sub={`${models.data.pendingResults} not yet in the model`} icon={<ClipboardCheck size={18} />} />
        <Stat label="Hit rate" value={rs.length ? pct(hit.length / rs.length, 0) : "–"} sub={`${exactly} exact irregularity-type matches`} />
        <Stat label="₹ assessed" value={<CountUp value={assessed} format={inr} />} sub={rs.length ? `model expected ${inr(expected)} (${pct(assessed / Math.max(1, expected), 0)})` : "no visits yet"} tone="good" />
        <Stat label="Explore vs ranked" value={explore.n ? `${inr(explore.perVisit)} / ${inr(exploit.perVisit)}` : "–"} sub="₹ per visit: exploration vs ranked packs" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader
              icon={<ClipboardCheck size={17} />}
              title="Approved packs awaiting results"
              subtitle="Record each visit, or simulate the squad's day (demo: fills outcomes from the synthetic ground truth)"
            />
            {open.length === 0 ? (
              <Empty
                title="No approved pack has open visits"
                action={
                  <Link href="/raid-planner">
                    <Button size="sm">Go to raid planner</Button>
                  </Link>
                }
              >
                Approve packs in the raid planner first. They show up here for the squads to report back.
              </Empty>
            ) : (
              <div className="space-y-3">
                {open.map(({ plan, pack }) => (
                  <OpenPack key={pack.id} plan={plan} pack={pack} busy={busy} onRecord={(b) => record(plan, pack, b)} />
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Recorded results" subtitle="Predicted against found, newest first" />
            {rs.length === 0 ? (
              <p className="text-sm text-muted">Nothing recorded yet.</p>
            ) : (
              <div className="max-h-[480px] overflow-auto scroll-thin">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface">
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                      <th className="pb-2 font-medium">Consumer</th>
                      <th className="pb-2 font-medium">Predicted → found</th>
                      <th className="pb-2 text-right font-medium">Expected</th>
                      <th className="pb-2 text-right font-medium">Assessed</th>
                      <th className="hidden pb-2 pl-4 font-medium md:table-cell">By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rs.slice(0, 200).map((r) => (
                      <tr key={r.id} className="border-t border-line">
                        <td className="py-2">
                          <p className="font-mono text-[12px] text-ink">{r.consumer}</p>
                          <p className="text-[11px] text-muted">
                            {r.feeder} · {r.mode === "EXPLORE" ? "explore" : "ranked"}
                          </p>
                        </td>
                        <td className="py-2 text-[12.5px]">
                          <span className="text-muted">{IRR_LABEL[r.predicted]}</span> →{" "}
                          <span className="font-medium" style={{ color: IRR_COLOR[r.result] }}>
                            {IRR_LABEL[r.result]}
                          </span>
                        </td>
                        <td className="py-2 text-right text-muted tnum">{inr(r.expectedRs)}</td>
                        <td className="py-2 text-right font-semibold tnum">{inr(r.assessedRs)}</td>
                        <td className="hidden py-2 pl-4 text-[11.5px] text-muted md:table-cell">
                          {r.officer}
                          {r.simulated && " (sim)"}
                          <br />
                          {shortDate(r.recordedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className={training ? "ring-2 ring-sky/40" : ""}>
            <CardHeader icon={<BrainCircuit size={17} />} title="Retrain the models" subtitle={`Live: v${models.data.version} · trained ${shortDate(models.data.trainedAt)}`} />
            <p className="text-[13px] text-muted">
              <b className="text-ink">{models.data.pendingResults}</b> new field result{models.data.pendingResults === 1 ? "" : "s"} since the last training. Retraining reruns
              grouped cross-validation, so the new version is only as good as the scores below say.
            </p>
            <Button onClick={retrain} disabled={training || models.data.pendingResults === 0} className="mt-3 w-full">
              {training ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Training v{models.data.version + 1}…
                </>
              ) : (
                <>
                  <RefreshCw size={15} /> Retrain as v{models.data.version + 1}
                </>
              )}
            </Button>
            {training && progress?.phase === "retrain" && (
              <div className="mt-3" role="status" aria-live="polite">
                <div className="flex justify-between text-[12px]">
                  <span className="truncate text-muted">{progress.step}</span>
                  <span className="font-semibold tnum text-navy">{Math.round(progress.pct * 100)}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-gradient-to-r from-sky to-navy transition-[width] duration-500" style={{ width: `${Math.round(progress.pct * 100)}%` }} />
                </div>
              </div>
            )}
            <div className="mt-4 space-y-1.5">
              {models.data.history
                .slice()
                .reverse()
                .slice(0, 5)
                .map((h) => (
                  <div key={h.version} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-1.5 text-[12px]">
                    <span className="font-medium text-ink">v{h.version}</span>
                    <span className="text-muted tnum">WAPE {h.wape.toFixed(3)}</span>
                    <span className="text-muted tnum">F1 {h.macroF1.toFixed(2)}</span>
                    <span className="text-muted tnum">{h.inspections} insp.</span>
                  </div>
                ))}
            </div>
          </Card>

          <Card>
            <CardHeader icon={<History size={17} />} title="Audit trail" subtitle="Every plan, approval, override and retrain" />
            <ul className="max-h-[420px] space-y-2.5 overflow-auto scroll-thin">
              {(audit.data ?? []).slice(0, 60).map((a, i) => (
                <li key={i} className="border-l-2 border-line pl-3 text-[12px]">
                  <p className="font-medium text-ink">{a.action.replace(/_/g, " ").toLowerCase()}</p>
                  <p className="font-mono text-[11px] text-muted">{a.target}</p>
                  {a.note && <p className="text-muted">&ldquo;{a.note}&rdquo;</p>}
                  <p className="text-[11px] text-muted">
                    {a.officer} · {shortDate(a.at)}
                  </p>
                </li>
              ))}
              {!audit.data?.length && <li className="text-[13px] text-muted">No actions yet.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function OpenPack({ plan, pack, busy, onRecord }: { plan: RaidPlan; pack: Pack; busy: string | null; onRecord: (b: Record<string, unknown>) => void }) {
  const items = pack.items.filter((i) => !i.removed);
  const openItems = items.filter((i) => !i.result);
  return (
    <div className="rounded-xl border border-line">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2/60 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-ink">
            Team {pack.team} · <span className="font-mono">{pack.feeder}</span> <span className="font-normal text-muted">· {DIVISION_BY_CODE[pack.division].name}</span>
          </p>
          <p className="text-[11.5px] text-muted">
            {plan.date} · approved by {pack.officer} · {items.length - openItems.length}/{items.length} recorded
          </p>
        </div>
        {pack.mode === "EXPLORE" && <Badge tone="sky">Explore</Badge>}
        <Button size="sm" variant="secondary" disabled={busy === pack.id} onClick={() => onRecord({ simulate: true })}>
          {busy === pack.id ? <Loader2 size={14} className="animate-spin" /> : <Dices size={14} />} Simulate field day
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {openItems.map((it) => (
          <VisitRow key={it.score.id} pack={pack} item={it} busy={busy === pack.id + it.score.id} onSave={(result, assessedRs) => onRecord({ consumerId: it.score.id, result, assessedRs })} />
        ))}
      </ul>
    </div>
  );
}

function VisitRow({ item, busy, onSave }: { pack: Pack; item: Pack["items"][number]; busy: boolean; onSave: (r: IrrClass, rs: number) => void }) {
  const s = item.score;
  const [result, setResult] = useState<IrrClass>(s.topClass);
  const [amount, setAmount] = useState("");
  return (
    <li className="flex flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[12.5px] text-ink">{s.id}</p>
        <p className="text-[11.5px] text-muted">
          {CATEGORY_LABEL[s.category]} · {s.sanctionedKW} kW · predicted {IRR_LABEL[s.topClass].toLowerCase()} · {inr(s.expectedRs)}
        </p>
      </div>
      <Select value={result} onChange={(v) => setResult(v as IrrClass)} className="h-9 md:w-48" aria-label={`What the visit to ${s.id} found`}>
        {IRR_CLASSES.map((k) => (
          <option key={k} value={k}>
            {IRR_LABEL[k]}
          </option>
        ))}
      </Select>
      <input
        value={result === "NOIRR" ? "" : amount}
        disabled={result === "NOIRR"}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
        placeholder="₹ assessed"
        inputMode="numeric"
        className={`${inputCls} h-9 md:w-32`}
        aria-label="Amount assessed in rupees"
      />
      <Button size="sm" disabled={busy || (result !== "NOIRR" && !amount)} onClick={() => onSave(result, Number(amount || 0))}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
      </Button>
    </li>
  );
}
