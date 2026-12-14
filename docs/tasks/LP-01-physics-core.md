# LP-01 loco-pilot-physics-core

> **Folder rule (hard):** all code, assets, tests and docs go in the normal repo tree at `C:\Guru\Learning\JaitraPlay` (game code `apps/ui/src/locopilot/`, assets `apps/ui/public/locopilot/`, card copy `docs/tasks/`). Create NOTHING under `C:\Guru\Learning\_codex` except the result note. No tools/deps under `_codex`; portable tools go in `JaitraPlay\.tools\`.
> Keep the result note short (AGENTS.md format); Claude reads only that.

New standalone game **Jaitra Loco Pilot**. Spec: project doc `loco-pilot-game-spec-2026-12-14.md` (summary here is enough).
It must share NO code/state with Jaitra Express (`apps/ui/src/rail/`), Road Trip or Build-a-Track. New folder
`apps/ui/src/locopilot/` only. This card: physics + data + auto-driver + what-if runner, no rendering.

## Data (`data.ts`) — real figures, keep the source comment on each
- WAP-7 electric: 123 t, max 4,740 kW, starting TE 322.4 kN, 140 km/h, needs OHE. (Wikipedia WAP-7)
- WDP-4D diesel: ~126 t, 3,360 kW (4,500 hp), TE 429 kN, 135 km/h, any route. (Wikipedia WDP-4 / indiarailinfo)
- Vande Bharat EMU 8/16/20 cars: 16-car 6,720 kW, 851.2 kN, ~392 t, 160 km/h service, 0–100 km/h ≈ 52 s;
  8-car 3,360 kW/425.6 kN/~200 t; 20-car 8,400 kW/1,064 kN (mass estimate 24.5 t/car). Alternate cars motored. Needs OHE.
- Banker: WAG-9, 123 t, 4,564 kW, starting TE 475 kN (pair used on ghats).
- LHB coaches (tare): AC chair car 39.5 t, AC 3-tier 45.6 t, sleeper ~41 t, general ~40.7 t, pantry ~45 t (tuning),
  guard van/SLR 38.2 t; length 23.54 m. Add ~4 t passenger load per coach.
- Routes (game-length, real grades): Plains 6 km level/1:200, 130 km/h; **Kasara Ghat** 1 km approach + 3 km at 1 in 37
  with r=350 m curves, tunnels, low limit, Igatpuri at top; Konkan 6 km 1:150 undulating, wet patches, long bridges;
  Desert 8 km level, NOT electrified. Segments: length, grade, radius, electrified, wet, limit, tunnel/bridge, station.

## Physics (`physics.ts`) — deterministic, fixed 120 Hz, pure TS, no three.js
- Each vehicle a 1-D mass along route; spring-damper couplers with ±3 cm slack (run-in/out felt, coaches jostle).
- Traction per powered vehicle: notch/8 × min(startTE, P/v), capped by grip μ·m_driven·g (μ 0.30 dry, ~0.18 wet,
  +0.05 with sand). Over grip → wheel slip flag, force drops to ~0.8× grip.
- Resistance: Davis A+Bv+Cv² per vehicle (lead has bigger air term), grade m·g·sinθ at each vehicle's own position,
  curve resistance ∝ 1/radius. Static friction handled so a stopped train holds still (no jitter).
- Air brake with per-vehicle propagation delay (~0.06 s/vehicle) and build-up; max decel ~0.8 m/s² loco-hauled,
  ~1.1 m/s² Vande Bharat. Regen tracked for energy stat on electrics.
- Config check: electric/VB on non-electrified route → not allowed (UI greys it, Mimo explains).
- Stall: lead < 0.3 m/s, full notch, uphill, 4 s → banker pair couples at the rear, detaches at the summit.
- Guardian (never scary): overspeed > limit+8 km/h → auto brake; no derailment/crash state exists.
- Output per step: positions, speeds, coupler forces, slip, notch/brake, banker state, events (station, tunnel, summit).

## Auto-driver + what-if (`driver.ts`, `whatif.ts`)
- Auto-driver: follows limits with look-ahead braking, stops at stations. Used for auto-drive mode AND all what-if runs.
- What-if: re-run the same route with auto-driver for: his config, each other engine (same coaches; VB 8/16),
  his coaches −4 / −8 / +4, with/without banker. Metrics: time, needed banker?, top speed, slip seconds, energy kWh.
  Pick the single best "lesson" line (e.g. "With 8 fewer coaches you climbed without help!"). Must run in a Web Worker,
  all alternatives < 300 ms total on JaitraPC.

## Tests (vitest, must pass — these are the physics acceptance)
1. Kasara 1:37 dry, from standstill: WAP-7 + 24 coaches + SLR STALLS → banker; WAP-7 + 12 coaches climbs alone;
   VB-16 climbs alone; WDP-4D + 24 dry climbs slowly, wet slips/stalls.
2. VB-16 on level: 0–100 km/h in 45–60 s. WAP-7 + 24 slower than VB-16 to 100.
3. Stopped train on 1:37 with brakes stays put (< 1 cm drift in 60 s).
4. Determinism: same inputs → identical outputs. 5. Electric on Desert rejected. 6. Guardian caps overspeed.
7. Perf: 900 s sim, 27 vehicles, < 60 ms in node.
Plus AGENTS.md standard tests. Report in the result the measured times/values for tests 1–2 and 7.
