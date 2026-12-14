# LP-03 loco-pilot-drive (needs LP-01, LP-02)

> **Folder rule (hard):** all code, assets, tests and docs go in the normal repo tree at `C:\Guru\Learning\JaitraPlay` (game code `apps/ui/src/locopilot/`, assets `apps/ui/public/locopilot/`, card copy `docs/tasks/`). Create NOTHING under `C:\Guru\Learning\_codex` except the result note. No tools/deps under `_codex`; portable tools go in `JaitraPlay\.tools\`.
> Keep the result note short (AGENTS.md format); Claude reads only that.

Driving scene in three.js (existing dependency), physics from LP-01 running in a worker at 120 Hz, render interpolated.
- Routes built as real 3D track from LP-01 segments: broad-gauge rails + sleepers + ballast, curves with cant,
  OHE masts/wires on electrified parts, tunnels with portals, girder bridges, stations (yellow English boards, platforms,
  chai stall), level crossing with gateman, fields/ghats/coast/desert scenery.
- Train: every vehicle placed by its physics position, bogies follow the rail, body sway on curves, visible coupler
  jostle; banker pair rolls up and couples on with a clunk, detaches at summit.
- Controls: default **auto-drive** for first 3 runs (he does horn, guard flag, station stops); then **levers**:
  throttle notches 0–8, brake lever, horn, sand, headlight. Keyboard backup. Optional body-lean beta reusing the shared
  camera worker, off by default.
- HUD (icons): big speedometer, slope arrow, pull-vs-heavy bar, wheel-grip light (slip = sparks), coach dots,
  side-view mini strip of the route.
- Cameras: cab, chase, side view, drone on the ghat. Rain/wet on Konkan. Mimo voice lines for events.
- Records the run (config, inputs, metrics) for LP-05.
Tests: scene builds for all 4 routes headless; auto-drive completes each route; standard tests.

## Graphics quality bar (owner: "it must use good graphics")
Aim for console-game look, not toy/low-poly: real-scale broad-gauge track and rolling stock, detailed liveries,
PBR textures (rust, dust, wet), real sky lighting, shadows and reflections on the train body. Use three.js WebGPU
renderer if stable in our Electron, else WebGL2 with the same features. Save before/after screenshots of each route to
`docs/screens/locopilot/` so Claude can review the look; if anything still looks flat, list it in the result note.
