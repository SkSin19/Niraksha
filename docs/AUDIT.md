# NIRIKSHA — audit, fixes and design upgrade

This document records a full pass over the app:

1. Everything the app does.
2. Every functional fault and UX/UI flaw found, and how each was fixed.
3. The redesign (theme, GSAP motion, Three.js scenes).
4. What a self-review in the browser turned up afterwards.

Status: all items below are fixed unless marked **open**. `tsc`, `eslint` and `next build` pass.

---

## 1. Feature inventory

### Pages

| Page | Functions |
| --- | --- |
| **Command centre** `/` | AT&C / BE / CE vs RDSS target (gauge + count-up), loss split (technical · billing · collection), 24-month trend, division ranking (links into feeders), feeders billing below the model's range, model scoreboard, **3D grid twin** |
| **Feeder losses** `/feeders` | Sortable table of every feeder; filters (division, type, anomaly view, search); URL state (`?division=`, `?view=`, `?f=`); CSV export; feeder drawer |
| **Feeder drawer** | Energy waterfall, BE vs model with 90% conformal band, 15-min load vs peers, **3D load terrain (12 months)**, drivers (Saabas contributions), ranked remedies, top consumers to inspect |
| **Raid planner** `/raid-planner` | Generate daily packs (date, division, squads, visits, exploration share, ₹ or kWh objective); approve / reject with reason / re-open / drop visit; **approve all pending**; **3D deployment map**; printable evidence sheets |
| **Field results** `/field-results` | Record visit outcomes or simulate a field day; predicted vs found; retrain with **live progress**; audit trail |
| **Model lab** `/models` | WAPE, macro-F1, ₹ per 100 inspections vs baselines; robustness; conformal coverage; confusion matrix; gains curve; feature importance; versions; scoring playground |
| **Energy audit** `/energy-audit` | Quarterly DISCOM / division / feeder account, CSV, print |
| **Business case** `/impact` | Live ROI / IRR / payback calculator, cash-flow table, roadmap |
| **How it works** `/about` | Concept, risks, glossary |

### Shell

- Sidebar.
- Header with retrain status, search button, theme toggle and officer chip.
- **Command palette (Ctrl/⌘ K)**.
- **Toasts**.
- Boot overlay with real training progress.
- Skip link.

### API

The API serves overview, feeders, feeder detail, candidates, score, plans, decisions, field results, models, retrain, energy audit (JSON/CSV), audit log, and **`/api/status`** (new: training progress without waiting for training).

---

## 2. Functional faults (backend / logic)

| # | Fault | Fix |
| --- | --- | --- |
| F1 | Training ran synchronously and blocked the event loop for ~15 s; every request hung, and the progress overlay could not update | `trainAll` is async and yields between folds (`setImmediate`); progress is reported to `globalThis` and served by `/api/status` |
| F2 | Boot overlay showed a fake timer, not real progress | Overlay polls `/api/status` and shows the real step and percentage; error state with retry |
| F3 | Retrain gave no progress and no completion signal; the page could show stale models | Field results polls status, reloads when done, toasts "Model vN is live"; header pill shows retraining |
| F4 | Retrain failure left the system "training" forever | Failure sets an error status and writes a `RETRAIN_FAILED` audit entry |
| F5 | Retrain "pending results" count could be wrong when results arrived during training | Snapshot of the result count at start; pending = results added since |
| F6 | `createPlan` accepted bad input (no officer, malformed date, unknown division/objective, NaN numbers) | Validation of each field, numeric coercion and clamping; clear 400 messages |
| F7 | With 1 squad, the exploration share still produced an exploration team (0 exploit teams) | Exploration needs ≥2 squads; the UI says so |
| F8 | Exploration picks could duplicate exploit areas; fewer packs than squads went unexplained | Deduped picks, backfill from exploit areas, `note` banner when packs < squads |
| F9 | Plan ids could collide after deletion / restart | Sequential id from existing plans |
| F10 | No open areas → crash | Clear error "No open areas left…" |
| F11 | Approve / reject allowed on an already decided pack; approve allowed on an empty pack; last visit could be dropped | State machine: decide only PENDING (re-open first), no empty approval, cannot drop the last visit, unknown action → 400 |
| F12 | `recordResults` accepted any consumer id, result or amount (negative, NaN, absurd) | Validated id, result enum and ₹ range (0–5 crore) |
| F13 | `/api/score` accepted non-numeric or out-of-range fields and any meter type | `finite()` validator with ranges; meter enum; `kwh12` must have 12 numbers |
| F14 | `/api/candidates?limit=abc` returned nothing | NaN / ≤0 defaults to 100, max 500 |
| F15 | Division collection efficiency was averaged per feeder (unweighted) | Σ collected / Σ billed |
| F16 | Validation errors came back as 500 | Error classifier maps validation messages to 400 |
| F17 | Hot-reloaded server kept an old state shape | `STORE_VERSION` forces a rebuild |

## 3. UX / UI flaws

| # | Flaw | Fix |
| --- | --- | --- |
| U1 | No feedback after actions (generate, approve, record, retrain): users could not tell whether anything happened | Toast system (success / error / info), GSAP entry, auto-dismiss |
| U2 | Errors shown only in the console or as raw text | Toasts carry the server's message |
| U3 | Approving 8 packs = 8 clicks | "Approve all N pending" |
| U4 | Buttons enabled where the action would fail (approve empty pack, drop last visit) | Disabled with a reason |
| U5 | Probabilities read as certainty ("72%") | "72% this finding · 85% any", tooltip on biased records |
| U6 | Feeder filters lost on reload / not shareable | URL state for division, view and open feeder; links from the command centre and palette |
| U7 | Sort direction was always ascending (largest loss at the bottom) | Per-column default direction; `aria-sort` |
| U8 | Table rows were mouse-only | Rows focusable, Enter/Space opens, open row highlighted |
| U9 | Empty filter result = blank table | Empty state with "Clear filters" |
| U10 | Drawers / modals: no focus trap, Escape closed every layer, focus lost on close, page scrolled behind | `useDialog`: focus trap, top-most Escape, focus restore, scroll lock; modal max-height with scroll |
| U11 | Charts invisible to screen readers and keyboard | `role="img"` + labels; line chart keyboard navigation |
| U12 | Selects / search without labels | `aria-label`, `type="search"` |
| U13 | Officer chip could not be cancelled | Escape / cancel; editable from the palette |
| U14 | No way to jump around quickly | Command palette: pages, actions, divisions, every feeder |
| U15 | CSV download leaked object URLs and had a generic name | `revokeObjectURL`, filename includes division |
| U16 | Light-only UI, harsh for control rooms | Dark theme (default) + light theme, no flash on load, print always light |
| U17 | "3D year" segmented label wrapped onto two lines | `whitespace-nowrap` |

## 4. Design upgrade — unique and dynamic

### Theme

- Full token system: ink, surface, navy, ember, sky, status colours, each with dark overrides.
- Dot-grid backdrop with glows.
- Cards carry a pointer-tracking spotlight.
- A pre-paint script avoids a theme flash.

### GSAP motion layer

There is one `MotionDirector` for the whole app. Pages only tag elements:

- `data-reveal`: staggered fade and rise on scroll.
- `data-draw`: SVG lines draw themselves.
- `data-grow="x|y"`: bars grow from their base.

Other GSAP pieces:

- `CountUp` numbers re-count from the old value when data changes.
- `Magnetic` primary calls to action.
- An approval stamp animation.
- A page-enter transition.
- Toast entry.

Motion respects `prefers-reduced-motion`, and a fallback shows content if JS never runs.

### Three.js scenes

All three use R3F and load lazily: `next/dynamic`, mounted only when in view.

1. **Grid twin** (command centre): divisions sit in geographic position (from lat/lng, relaxed so they never overlap).
   - Hex towers: height = AT&C, colour = loss band.
   - Feeders spiral around their hub.
   - Particles flow along lines, and leaking energy shows in ember.
   - Below-range feeders pulse.
   - Hover gives a tooltip; clicking opens the division or feeder.
   - Cinematic camera intro.
2. **Load terrain** (feeder drawer): 12 months × 96 quarter-hours as a surface.
   - Hooking shows as a ridge in the night/evening bands.
   - Hover reads MW; the scene auto-rotates.
3. **Deployment map** (raid planner): one beacon per pack.
   - Height = expected ₹; colour = status / exploration.
   - Arcs from the division office with a moving squad dot.
   - The camera frames the day's packs.
   - Clicking a beacon jumps to its pack.

Every scene follows the theme and has a WebGL fallback.

## 5. Self-review findings (browser pass)

| # | Found | Fix |
| --- | --- | --- |
| S1 | Hydration mismatch: the motion director touched streamed Suspense HTML before React hydrated it | Elements are animated only under a `data-live` ancestor, which is set from an effect after hydration |
| S2 | drei `<Html>` labels caused React 19 "synchronously unmount a root" errors | Own `LabelLayer` / `LabelProjector`: plain DOM labels projected each frame, no extra React roots |
| S3 | Grid twin camera first too close (cropped), then too far (intro stalled under low frame rates) | Camera fitted to the map extent and aspect; intro driven by wall-clock time, not tween ticks |
| S4 | Deployment map cropped packs at the edge | Camera frames the packs and their hubs |
| S5 | Reveal blur looked smeared and was costly | Fade and rise only |
| S6 | **Light theme:** raid-plan and ROI hero cards rendered white-on-white | The card spotlight was unlayered CSS overriding the gradient utility; moved into `@layer components` |
| S7 | `@gsap/react` installed but unused | Removed |

Verified in the browser:

- All 8 pages in dark and light themes.
- Palette search ("plan raids").
- Approve-all with toast and beacons turning green.
- Real training progress (0.24 → 0.67 → done in ~17 s, server responsive throughout).
- 3D terrain with no dev-overlay issues.

### Open / not done

- Phone layouts were not re-checked after the redesign. The 3D scenes are sized for tablet and desktop.
- The evidence-sheet print preview was not re-checked after the modal gained a max-height. Print CSS resets the overflow, but it is untested.
- The app is not a git repository, so nothing is committed.
