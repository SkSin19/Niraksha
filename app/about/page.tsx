import { ArrowRight, BrainCircuit, Database, RefreshCw, Route, UserCheck } from "lucide-react";
import Link from "next/link";
import { PageIntro } from "@/components/shell";
import { Badge, Card, CardHeader } from "@/components/ui";
import { IRR_CLASSES, IRR_COLOR, IRR_LABEL } from "@/lib/domain";

const FLOW = [
  { icon: Database, t: "Data in", d: "Feeder energy (S3), 15-min load (S1), past inspections", tone: "border-navy/30 bg-surface" },
  { icon: BrainCircuit, t: "AI models", d: "Loss split + what an inspection will find and assess", tone: "border-navy bg-navy text-on-accent" },
  { icon: Route, t: "Raid plan", d: "Ranked areas, ranges, reasons, evidence sheets", tone: "border-navy/30 bg-surface" },
  { icon: UserCheck, t: "Officer", d: "Approves or overrides every pack", tone: "border-ember/50 bg-ember-soft" },
];

const GLOSSARY = [
  ["AT&C loss", "Aggregate Technical & Commercial loss = 1 − billing efficiency × collection efficiency. The share of energy bought that never turns into money."],
  ["Billing efficiency (BE)", "Energy billed ÷ energy input to the feeder."],
  ["Collection efficiency (CE)", "Revenue collected ÷ revenue billed."],
  ["Technical loss", "I²R heating in lines and transformers. Estimated per feeder from its own 15-minute load curve: loss ∝ peak² × loss-load-factor."],
  ["WAPE", "Weighted absolute percentage error: Σ|actual − predicted| ÷ Σ actual billed energy. Lower is better."],
  ["Macro-F1", "Average F1 over all irregularity types, so rare types count as much as common ones."],
  ["Grouped cross-validation", "Folds split by feeder, so every score is on feeders and consumers the model has never seen, like the hidden test split."],
  ["Conformal prediction", "Turns past errors into a range with a guaranteed hit-rate (here 90% for billing efficiency, 80% for ₹)."],
];

export default function About() {
  return (
    <div className="space-y-5">
      <PageIntro eyebrow="Odisha Energy Innovation Hackathon 2027 · Problem 3" title="How NIRIKSHA works">
        An AI copilot that shows Odisha DISCOMs where each feeder loses energy and turns it into ranked, explainable inspection plans that recover more per visit.
      </PageIntro>

      <Card>
        <CardHeader title="The loop" subtitle="Field results and officer overrides flow back to retrain the models. No automatic penalties." />
        <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-center">
          {FLOW.map((f, i) => {
            const Icon = f.icon;
            return (
              <div key={f.t} className="flex flex-1 items-center gap-3">
                <div className={`flex-1 rounded-2xl border-2 p-4 ${f.tone}`}>
                  <Icon size={20} className="mb-2 opacity-80" />
                  <p className="font-semibold">{f.t}</p>
                  <p className="mt-0.5 text-[12.5px] opacity-75">{f.d}</p>
                </div>
                {i < FLOW.length - 1 && <ArrowRight className="hidden shrink-0 text-muted lg:block" size={20} />}
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-dashed border-sky/50 bg-sky-soft/40 py-2 text-[12.5px] text-sky-ink">
          <RefreshCw size={14} /> Field results + overrides → retrain (Field results page) → re-validated before going live (Model lab)
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="1 · The problem" />
          <p className="text-[13.5px] leading-relaxed text-ink">
            AT&C loss is the DISCOM&apos;s biggest leak: <b>TPSODL 22.8%, TPCODL ~19%</b> against the RDSS target of 12–15% (OERC filings). Honest consumers pay for it
            through tariffs, and enforcement squads spend scarce field days on low-yield checks.
          </p>
        </Card>
        <Card>
          <CardHeader title="2 · How it is handled today" />
          <p className="text-[13.5px] leading-relaxed text-ink">
            Feeder loss is read from billing <b>after</b> month-end and compiled in spreadsheets for the quarterly BEE energy audit. Inspections come from tip-offs and past
            suspicion. Nobody forecasts what a visit will find or how much it will assess.
          </p>
        </Card>
        <Card>
          <CardHeader title="3 · Why it is hard in Odisha" />
          <p className="text-[13.5px] leading-relaxed text-ink">
            Long rural and tribal LT lines, cyclone damage and seasonal pump load blur technical and commercial loss. De-hooking drives in some areas need police support, so a
            wasted visit also costs safety. Records lean towards places <b>already suspected</b>.
          </p>
        </Card>
        <Card className="bg-sky-soft/50">
          <CardHeader title="4 · The baselines to beat" />
          <ul className="space-y-1.5 text-[13.5px] text-ink">
            <li>
              <b>Billed energy:</b> input × 0.681 → WAPE 0.18. Target ≤ 0.12.
            </li>
            <li>
              <b>Irregularity type:</b> most common type in each division → macro-F1 0.24. Target ≥ 0.40.
            </li>
            <li>
              <b>Field value:</b> ₹ assessed per 100 inspections, against today&apos;s order of visits.
            </li>
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="What each model does" />
          <div className="space-y-4 text-[13.5px] leading-relaxed text-ink">
            <div>
              <p className="font-semibold">Billing-efficiency model (feeder × month)</p>
              <p className="text-muted">
                Gradient-boosted trees predict what share of input a feeder <i>should</i> bill, from input energy, network length and density, load factor, night and evening
                ratios from the 15-minute curve, physics-based technical loss, season, cyclone months, and how neighbouring and similar feeders bill. It never uses the
                feeder&apos;s own billing for that month. When actual billing falls below the 90% conformal range, the gap is unexplained commercial loss.
              </p>
            </div>
            <div>
              <p className="font-semibold">Inspection-outcome model (consumer)</p>
              <p className="text-muted">
                A multiclass boosted model gives the probability of each irregularity code. A second model gives the ₹ assessment for each code. Expected ₹ = Σ P(code) × ₹(code),
                with an 80% conformal range. Per-class thresholds are tuned on one CV repeat and scored on another, so rare classes are not overfitted.
              </p>
            </div>
            <div>
              <p className="font-semibold">Raid planner</p>
              <p className="text-muted">
                Each squad gets one feeder area: the top visits by expected ₹ (or kWh), ordered by DT so the route stays short. About 10% of team-days go to under-inspected
                areas, ranked by their optimistic value, so the records stop leaning towards old suspicion. Tribal or agricultural hotspots are flagged for police support.
              </p>
            </div>
            <div>
              <p className="font-semibold">Explanations</p>
              <p className="text-muted">
                Every score is broken down into feature contributions (tree path attribution), shown in plain language: &ldquo;consumption fell 48% vs previous 6
                months&rdquo;, &ldquo;feeder night load 1.3× average&rdquo;.
              </p>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Irregularity codes" subtitle="Used as-is from the enforcement register, never re-mapped or guessed" />
          <ul className="space-y-2">
            {IRR_CLASSES.map((k) => (
              <li key={k} className="flex items-center gap-2.5 text-[13px]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: IRR_COLOR[k] }} />
                <span className="w-16 font-mono text-[12px] text-muted">{k}</span>
                <span className="text-ink">{IRR_LABEL[k]}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Risks and how they are handled" />
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-hero text-left text-white">
                <th className="rounded-l-lg px-3 py-2 font-medium">Risk</th>
                <th className="rounded-r-lg px-3 py-2 font-medium">How it is handled</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Rare FSMTR/NOIRR classes make macro-F1 noisy", "Per-class thresholds tuned on repeated CV"],
                ["Past inspections biased to suspected areas", "Explore 10% of team-days; officer signs off"],
                ["Unconfirmed codes; partial S1 feeder join", "Codes used as-is, never guessed; fallback model"],
                ["A score is mistaken for proof", "Evidence sheets say 'lead, not proof'; no automatic penalty"],
              ].map(([r, h]) => (
                <tr key={r} className="border-b border-line">
                  <td className="px-3 py-2.5 text-ink">{r}</td>
                  <td className="px-3 py-2.5 text-muted">{h}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card>
          <CardHeader title="Glossary" />
          <dl className="space-y-2.5 text-[13px]">
            {GLOSSARY.map(([t, d]) => (
              <div key={t}>
                <dt className="font-semibold text-ink">{t}</dt>
                <dd className="text-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card className="border-warn/30 bg-warn-soft/40">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-semibold text-ink">About the data in this build</p>
            <p className="text-[13px] text-muted">
              The official masked datasets are not public, so this build runs on a synthetic stand-in with the same tables and the physics and behaviour the concept note
              describes. Division names are real places; every feeder, DT and consumer code is synthetic. Swap <code className="rounded bg-surface px-1">generateDataset()</code>{" "}
              for CSV loaders and every page works unchanged.
            </p>
          </div>
          <Link href="/models">
            <Badge tone="navy" className="px-3 py-1.5 text-[12.5px]">
              See validation →
            </Badge>
          </Link>
        </div>
      </Card>
    </div>
  );
}
