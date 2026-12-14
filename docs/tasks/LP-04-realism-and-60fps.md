# LP-04 loco-pilot-realism-and-60fps (needs LP-03)

> **Folder rule (hard):** all code, assets, tests and docs go in the normal repo tree at `C:\Guru\Learning\JaitraPlay` (game code `apps/ui/src/locopilot/`, assets `apps/ui/public/locopilot/`, card copy `docs/tasks/`). Create NOTHING under `C:\Guru\Learning\_codex` except the result note. No tools/deps under `_codex`; portable tools go in `JaitraPlay\.tools\`.
> Keep the result note short (AGENTS.md format); Claude reads only that.

Goal: as realistic as possible while holding **60 fps at 2560x1440 on the RTX 3050**, physics untouched.
- Models: detailed WAP-7 (red/white, pantograph), WDP-4D (twin cab), Vande Bharat (aero nose), LHB coaches, SLR,
  WAG-9 banker. Build them yourself (procedural three.js geometry and/or Blender-made glTF from public reference
  photos); no copied logos; LODs (3 levels) and instancing for coaches/sleepers/masts. Record sources in docs/ASSETS.md.
- Rendering: PBR materials (metal, glass, dirt/grime), HDR sky with sun, cascaded shadows, fog in ghats, rain + wet
  sheen, headlight bloom, tone mapping, SMAA/TAA. Terrain with height maps; trees instanced.
- Sound: engine-specific (WAP-7 whine, EMD diesel throb, VB hum), two-tone horn, rail joint clack scaling with speed,
  coupler clunk, brake hiss, guard whistle, station ambience. CC0 or self-made; respect app volume cap.
- Adaptive quality: auto-drop shadows/res scale/LOD when frame time > 16.6 ms; never drop the physics rate.
- Measure on JaitraPC for every route + camera: avg fps, 1% low, GPU ms, VRAM. Target avg ≥ 60, 1% low ≥ 50.
Report the numbers per route in the result, plus screenshots saved under `docs/screens/locopilot/`.

## Graphics quality bar (owner: "it must use good graphics")
Aim for console-game look, not toy/low-poly: real-scale broad-gauge track and rolling stock, detailed liveries,
PBR textures (rust, dust, wet), real sky lighting, shadows and reflections on the train body. Use three.js WebGPU
renderer if stable in our Electron, else WebGL2 with the same features. Save before/after screenshots of each route to
`docs/screens/locopilot/` so Claude can review the look; if anything still looks flat, list it in the result note.

## Also fix from LP-01/LP-02 review
- LP-02 built the Loco Shed and Yard in CSS 3D. Rebuild both as real three.js scenes with the same realistic models
  (shed interior, turntable, yard lines, coaches coupling on with a clunk), same tap/drag rules and tests.
- The LP-01 perf/timing tests fail under parallel vitest workers. Make them robust (relative budget or run in their
  own serial project) without loosening the real targets.
