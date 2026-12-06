# NIRIKSHA — AT&C loss copilot for Odisha DISCOMs

Odisha Energy Innovation Hackathon 2027 · Problem statement 3: **AT&C Loss Reduction and Power Theft Detection**.

NIRIKSHA shows a DISCOM where each feeder loses energy (technical, billing, collection) and turns that into
ranked, explainable inspection plans that recover more ₹ per visit. An officer approves every list, field
results flow back to retrain the models, and nothing triggers an automatic penalty.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

On the first request the server generates the dataset and trains every model (about 10–15 s on one CPU core).
An overlay shows progress; after that everything is in memory.

```bash
npm run report       # trains from scratch and prints the validation report in the terminal
npm run build        # production build
```

Officer decisions, plans and field results persist in `.niriksha/state.json` (git-ignored). Delete that
folder and restart the server to reset the demo.

## What is in the app

| Page | Who | What it does |
| --- | --- | --- |
| **Command centre** `/` | Everyone | AT&C, BE and CE against the RDSS target, 24-month trend, loss split, division ranking, feeders billing below the model's range, model scoreboard. |
| **Feeder losses** `/feeders` | Division EE | Every feeder's loss split, actual vs expected BE, CSV export. The drawer has an energy waterfall, BE vs model with a 90% conformal band, the 15-minute load curve against peers, the reasons behind the prediction, ranked remedies and the consumers to inspect. |
| **Raid planner** `/raid-planner` | Enforcement EE | Daily packs ranked by expected ₹ (or kWh): one feeder area per squad, visits ordered by DT, ~10% exploration teams, police-support flags. Approve, reject with a reason, drop single visits; printable evidence sheets. |
| **Field results** `/field-results` | Squads / EE | Record what each visit found (or simulate a field day from the synthetic ground truth), compare predicted vs found, retrain to a new model version, audit trail. |
| **Model lab** `/models` | Analysts / jury | WAPE, macro-F1 and ₹ per 100 inspections against both baselines and the concept-note targets, error by feeder type, robustness tests, conformal coverage, per-class F1, confusion matrix, gains curve, feature importance, version history and a scoring-API playground. |
| **Energy audit** `/energy-audit` | Commercial / BEE | Quarterly DISCOM, division and feeder energy account with loss bands; CSV download and print. |
| **Business case** `/impact` | Management | Live ROI / IRR / payback calculator reproducing the deck's cash-flow table (₹7.8 cr/yr, ROI 235%, IRR 180%, ≈11-month payback), pilot-to-state roadmap. |
| **How it works** `/about` | Everyone | The concept in plain language, risks and mitigations, glossary. |

Across the app:

- **3D views** (Three.js via React Three Fiber, loaded only when on screen):
  - a grid twin of the divisions and feeders on the command centre;
  - a 12-month load terrain in the feeder drawer;
  - a deployment map of the day's packs in the raid planner.
- **Motion:** a GSAP layer that pages opt into with `data-reveal`, `data-draw` and `data-grow`. It respects reduced motion.
- **Theme:** dark (default) and light, toggled from the header.
- **Command palette:** Ctrl/⌘ K.
- **Toasts** for every action.

See [docs/AUDIT.md](docs/AUDIT.md) for the full feature list, every fault and flaw fixed, and the design notes.

## Architecture

```
Next.js 16 (App Router, Cache Components)  ·  TypeScript  ·  Tailwind v4  ·  GSAP  ·  Three.js  ·  zero ML dependencies

app/                      pages (client components) + route handlers under app/api
components/               UI kit (ui.tsx), hand-rolled SVG charts (charts.tsx), shell, feeder drawer, evidence sheet,
                          motion.tsx (GSAP layer), toast.tsx, command-palette.tsx
components/three/         grid-twin, load-terrain, deploy-map (React Three Fiber) + labels.tsx overlay
lib/domain.ts             shared vocabulary: divisions, feeder types, irregularity codes, months
lib/types.ts              API payload types
lib/server/data.ts        synthetic S3/S1 stand-in (feeder_energy_monthly, enforcement_inspections, 15-min load)
lib/server/features.ts    feature engineering + plain-language descriptions for explanations
lib/server/ml/gbm.ts      gradient-boosted trees: histogram splits, L2 leaves, row/col sampling,
                          softmax multiclass, Saabas path contributions
lib/server/ml/metrics.ts  WAPE, macro-F1, confusion matrix, quantiles, grouped k-fold
lib/server/engine.ts      training, grouped CV, conformal ranges, consumer scoring, feeder analytics
lib/server/store.ts       process state, raid planner, officer decisions, field results, retrain, energy audit
scripts/train-report.ts   CLI validation report
```

Everything runs on one CPU server, on-premise, on masked IDs, as the concept note specifies.

## Models

**Billing efficiency (feeder × month).** Gradient-boosted regression, weighted by input energy. Features:
input energy, network length, consumer density, load factor, night and evening ratios from the 15-minute
curve, a physics technical-loss estimate (I²R ∝ peak² × LLF, so loss% ∝ avg × (0.3/LF + 0.7)), season,
cyclone month, coastal flag, feeder type, and the billing efficiency of neighbouring and similar feeders
(computed from training feeders only). A feeder's own billing for the month is never a feature.

**Irregularity type (consumer).** Softmax gradient boosting over the 7 codes (`HOOK`, `BYPASS`, `TAMPER`,
`UAL`, `MISUSE`, `FSMTR`, `NOIRR`), with class weights. Per-class score multipliers are tuned for macro-F1
on one CV repetition and evaluated on another.

**₹ assessment.** Gradient-boosted regression on log(₹) for each code, with Duan smearing.
Expected ₹ = Σ P(code) × ₹(code).

**Ranges.** Mondrian (per feeder type) split-conformal intervals for BE at 90%; conformal intervals on
log ₹ at 80%. Coverage is checked cross-conformally and reported in the Model lab.

**Validation.** 5-fold cross-validation grouped by feeder (so consumers are never shared between folds),
mirroring the hidden split. Both baselines are reproduced first:

| Metric | Baseline | Target (deck) | This build (synthetic data) |
| --- | --- | --- | --- |
| Billed-energy WAPE | input × mean BE → 0.166 | ≤ 0.12 | **0.104** |
| Irregularity macro-F1 | most common type per division → 0.10 | ≥ 0.40 | **0.51** |
| ₹ per 100 inspections | today's order (tip-offs, suspicion) | > today | **≈ +70%** |

The deck's baselines (0.18 and 0.24) come from the official S3 data; the synthetic stand-in reproduces the
same baseline *methods*, so its absolute numbers differ.

## API

All routes return JSON (`{ error }` with 400/404 on bad input).

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/status` | Training progress `{ phase, pct, step, error? }` (phase: boot · retrain · idle · error); answers at once, even while training |
| GET | `/api/overview` | Command-centre payload |
| GET | `/api/feeders` | All feeder summaries |
| GET | `/api/feeders/:code` | Feeder detail: series, drivers, load curve, remedies, top candidates |
| GET | `/api/candidates?division=&feeder=&class=&q=&limit=` | Scored consumers not inspected in 12 months |
| POST | `/api/score` | Score `{ consumerId }` or a raw record `{ feeder, category, sanctionedKW, meter, meterAge, kwh12[12], provisionalBills, arrearsMonths, dtPriorIrr }` |
| GET / POST | `/api/plans` | List plans (`?full=1` for every visit) / generate `{ date, division, teams, visitsPerTeam, exploreShare, objective, officer }` |
| GET | `/api/plans/:id` | One plan |
| POST | `/api/plans/:id/decision` | `{ packId, action: APPROVE \| REJECT \| RESET \| TOGGLE_ITEM, officer, note?, consumerId? }` |
| GET / POST | `/api/field-results` | List / record `{ planId, packId, officer, consumerId, result, assessedRs }` or `{ ..., simulate: true }` |
| GET | `/api/models` | Metrics, version history, conformal widths, training status |
| POST | `/api/models/retrain` | `{ officer }`: retrain in the background with all field results |
| GET | `/api/energy-audit?quarter=` · `/api/energy-audit/csv` | BEE quarterly report (JSON / CSV) |
| GET | `/api/audit-log` | Every plan, approval, override and retrain |

## Using the real data

The official masked datasets are not public, so `lib/server/data.ts` generates a synthetic stand-in with the
same tables and the physics and behaviour the concept note describes: long rural and tribal LT lines, a
coastal cyclone month, seasonal pump load, hooking visible as night and evening draw, and inspection records
biased towards already-suspected feeders. Division names are real places; every feeder, DT and consumer code
is synthetic.

To run on the real extracts, replace `generateDataset()` with loaders that return the same `Dataset` shape
(`feeders`, `months`, `consumers`, `inspections`). Fields prefixed with `_` are synthetic ground truth used
only by the "simulate field day" demo; set them to neutral values for real data.

## Safeguards

- Masked IDs only; runs on-premise on one CPU server.
- Every number shows a range and its reasons.
- An officer's name is required on every plan, approval, rejection (with reason), override and retrain; all
  are kept in an audit trail.
- Evidence sheets state that they are leads, not proof. There are no automatic penalties.
