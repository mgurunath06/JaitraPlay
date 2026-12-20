# LP-22 - Steam and coal freight engines (Loco Pilot)

Owner queue item 5. Add two engines to Loco Pilot, both on the real physics (LP-01 tests must pass; What-if uses real
values; Kid boost applies like the others):
1. Heritage steam loco (Indian broad-gauge style, WP/WG look - original model, no trademarks): smoke plume scaling
   with throttle, chuff rate tied to driving-wheel revolutions, steam whistle on the horn button (press-and-hold),
   cylinder-cock steam puffs on start, coal tender. Realistic low power/tractive effort; What-if explains the slow start.
2. Coal freight: loco hauling BOXN-style open coal wagons with coal heaps + a brake van at the end. Wagon count
   picker (10/20/40), heavy-train physics (long braking, slow start, grade limits, existing helper logic).
Picker: picture cards in the existing engine/rake picker, Mimo says the names. Distinct sound loops via the existing
per-engine sound system. Hold the frame-rate rule (smoke = instanced/pooled particles). Screenshots of both in
docs/tasks/LP-22-results/ during the final on-screen batch.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

