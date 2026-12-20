# LP-21 - Loco Pilot: Indian Maglev (Japanese L0 tech, Indian livery, South-India routes)

Owner (20 Dec 2026): a very fast maglev for Jaitra. Use the real Japanese L0 SCMaglev as the engineering and
look basis, but CUSTOMISE TO INDIA - tricolour livery and an Indian flag, Indian station names and scenery, on a
new South-India maglev corridor (Chennai - Rameswaram - Kanyakumari). This is a future/dream Indian maglev line
(it does not exist in reality); Mimo can say so. Build on the live PC, no sandbox, per AGENTS.md. Free assets only
(CC0/CC-BY, credit ASSETS.md). Frame-rate rule applies (native 1920x1080, avg >=57, 1% low >=54). No git - leave
uncommitted. If Jaitra is actively playing, do code + unit tests + npm run build, but defer the live app, live fps
and any relaunch until idle; say so in the result.

Code: apps/ui/src/locopilot/ ; assets apps/ui/public/locopilot/.

## 1. The train (real L0 maglev, Indian dress)
- Self-propelled trainset like Vande Bharat (NOT engine + coaches). Jaitra picks 7 / 12 / 16 cars.
- Look: aerodynamic long-nose L0 shape, white body with a saffron/white/green tricolour band and a small Indian
  flag on the nose/side; "Bharat Maglev" style name board. No copied real logos.
- Physics (new maglev model in the LP-01 core): NO wheels on the ground at speed -> NO adhesion/grip limit and NO
  wheel-slip (the key difference from every other engine - it floats on magnets). At high speed AERODYNAMIC DRAG
  dominates (large Davis C*v^2), plus levitation/guidance drag. Smooth, very strong pick-up, very high top speed,
  long gentle braking. Honest numbers Mimo can say: operational 500 km/h, design 550 km/h, world record 603 km/h.
- Runs ONLY on its own dedicated elevated maglev guideway, never on normal rails or the ghats - teach this
  ("no wheels, it flies on a special track").
- Still runs through the deterministic physics core so What-if can compare it honestly (e.g. maglev vs Vande Bharat).

## 2. Routes (new, South India, dedicated elevated guideway)
- Chennai -> Rameswaram -> Kanyakumari (and back). Dead-straight / gently-curved elevated beam along the coast.
  Highlights: Chennai start (city + coast), long coastal straights (palms, sea, fishing boats), the Pamban SEA
  CROSSING to Rameswaram (long sea bridge - the showpiece), Rameswaram temple town, then Kanyakumari (southern tip,
  three seas, Vivekananda rock, sunrise). Indian station boards (yellow), temples, coconut palms.
- Add these to the postcard route picker (icons + Mimo names). Maglev-only: these guideway routes are separate from
  the Indian-rail routes (Plains/Kasara/Konkan) and only the maglev can use them.

## 3. Sense of speed (must FEEL like 500+ km/h) - reuse LP-18 speed-feel, stronger
- Strong FOV kick; near-guideway beams/pylons flashing past (biggest cue); edge speed-lines; rising wind roar plus
  a smooth electromagnetic HUM (no rail-joint clack - maglev is smooth and quiet). Big speed number cheers past
  200 / 300 / 400 / 500 km/h. Keep inside the fps gate (quality flags so adaptive quality can drop effects).

## 4. Controls / feel
- Same tap-first controls (throttle notch, brake). Auto-drive supported. Kid boost applies for fast pick-up but
  What-if uses real (non-boosted) values. Horn = a soft modern maglev chime (not the diesel two-tone), via the
  LP-18 horn system.

## Done when
- Maglev selectable in the Loco Shed with 7/12/16 cars, Indian L0 livery + flag; runs only on the new guideway routes.
- Physics core has a maglev model (no adhesion limit, aero-dominated); existing LP-01 tests still pass; What-if can
  include the maglev. Core/UI/ruff/mypy/build pass or pre-existing failures recorded.
- Chennai-Rameswaram-Kanyakumari playable with the Pamban sea crossing; postcard picker entries added.
- Report: 0-100 / 0-300 km/h and top speed, fps avg and 1%-low in Cockpit + Chase. 4 screenshots (train close-up,
  Pamban sea crossing, a 500 km/h run, Kanyakumari) under docs/tasks/LP-21-results/.
- No git; leave uncommitted. Result note to C:\Guru\Learning\_codex\outbox\LP-21.result.md in the AGENTS.md format.

IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.
