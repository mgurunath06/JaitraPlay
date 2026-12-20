# UI-01b - Frame rate: island, menus and Loco Pilot spikes (coding-first)

UI-01 left the new Mimo's Island at 56.7 avg / 29.4 1% low and Road & Rail Town at 56.9 / 38.4 (gate: avg >= 57,
1% low >= 54). LP-18d (d9e498d) left an HSR Cockpit spike (1% low 11.3) and horn tap-to-sound ~53 ms (target < 50).
Find the causes by reading the code and using in-test/headless profiling (per-frame allocations, CSS animations on
large layers/box-shadows/filters, many simultaneous animations, layout thrash, non-composited animations, shader
first-use, audio graph work on press). Fix at the cause: transform/opacity-only animations, will-change on the few
moving layers, one rAF loop, pooled objects, pre-warmed shaders, horn buffer source started synchronously on
pointerdown. Keep the look. Measure island, Road & Rail Town and HSR Cockpit once in the final batch.

IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.
