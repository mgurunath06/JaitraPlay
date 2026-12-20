# PERF-01 - 1% lows across the game (coding-first, honest measurement)

Average fps holds ~57 everywhere, but 1% lows are below 54 on: Mimo's Island (~29), Road & Rail Town (~38), Maglev
and Steam (27-31), Movie camera on several routes, and the new Coach 3 view on HSR/Speed. Previous attempts
(UI-01b island instancing/shadow cadence/layers; UI-02 island mesh/draw order) regressed and were reverted - don't
repeat them.
1. Measurement first: build a deterministic headless/in-app frame-time recorder (per-frame ms, long-frame list with
   what ran in that frame: GC, shader compile, texture upload, React commit, audio). Use 20 s samples, 3 repeats,
   report median - 2-second samples are noise.
2. From the long-frame list, fix causes in code (pre-compile shaders for every engine/weather/camera at load, pool
   per-frame objects, move React state updates out of the render loop, throttle HUD updates to 10 Hz, avoid layout
   reads in rAF, stagger terrain/vegetation uploads). Keep visuals.
3. Final on-screen batch: Island, Town, Maglev cockpit, Steam cockpit, Plains Movie - before vs after, 20 s x 3.
   Ship nothing that makes any median worse.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

