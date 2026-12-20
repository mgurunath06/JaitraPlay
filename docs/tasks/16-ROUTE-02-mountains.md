# ROUTE-02 - Two new mountain routes: Nilgiri hills and Araku valley

Owner (20 Dec): steam and coal belong on scenic mountain routes. Add two routes, then add them to the ROUTE-01
pairing table (Nilgiri: Steam; Araku: Coal freight, and WDP-4D for a passenger run).
- Nilgiri hills (Mettupalayam -> Coonoor style): steep winding climb, tunnels, viaducts, tea gardens, misty hills,
  small hill stations; steam only. Keep it the existing broad-gauge physics (no rack sim needed), steep grades.
- Araku valley (Eastern Ghats, Visakhapatnam -> Araku style): many tunnels and bridges, valley views, waterfalls,
  coffee/forest hills, a ghat section with bankers for heavy coal trains.
Original procedural/CC0 terrain and assets only, use the existing terrain pipeline (tools/locopilot-terrain.mjs),
route visible <= 3 s, hold the frame-rate rule. Tests: both routes load and complete in auto-drive (sim) with their
engines; picker shows them only for allowed engines. Final batch: one screenshot each + 20 s fps.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

