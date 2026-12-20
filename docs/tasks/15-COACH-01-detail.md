# COACH-01 - Real detailing on coaches and wagons (no more blocks)

Owner (20 Dec): coaches look like blocks. Give every vehicle proper detail while holding the frame-rate rule.
- LHB coaches: window rows with frames and tinted glass, sliding doors with handrails and footsteps, gangway
  bellows between coaches, roof detail (AC units, ventilators, curved roof), underframe boxes, FIAT bogies with
  wheels/springs/brake discs, buffers/CBC couplers, Indian Railways style livery bands per class (AC chair, sleeper,
  general), coach number + class text on the side (original text, no logos), end lights on the last coach.
- Vande Bharat cars: aerodynamic nose, wide windows, door bands, inter-car covers, roof fairings, original livery.
- BOXN coal wagons: side ribs/stanchions, top chord, coal heap with texture, CASNUB bogies; brake van with
  verandah, ladder, tail lamp. Steam tender with coal and water hatch.
- Maglev cars: panel lines, window band, under-skirt levitation modules, inter-car fairings.
- Engines: check WAP-7 / WDP-4D / WAG-9 / steam for the same block look and add pantographs, cab windows, horns,
  headlights, handrails where missing.
How: procedural geometry + baked normal/AO maps or CC0 textures (credit in docs/ASSETS.md); 3 LODs per vehicle
(full detail near camera, simplified mid, box far), instancing for repeated parts (bogies, windows), shared atlases.
Close-up views (cockpit, outside, new coach-3/5/7 cameras) must look good. Final on-screen batch: 4 close-up
screenshots (LHB side, Vande Bharat nose, coal rake, maglev) into docs/tasks/COACH-01-results/ + 20 s fps on Plains
Outside and Coach 3 view; nothing may be slower than today's medians.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

