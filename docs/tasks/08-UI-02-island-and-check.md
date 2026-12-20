# UI-02 - Island smoothness + first real look at Maglev and Steam/Coal

1. Mimo's Island 1% low is ~29 fps (Road & Rail Town ~38); gate avg >= 57, 1% low >= 54. UI-01b tried instancing /
   shadow cadence / layer changes and regressed, so do NOT repeat those. Read the island code and find what costs
   time per frame (count of simultaneously animated DOM/CSS elements, filters/blur/box-shadow on moving layers,
   large repaint areas, JS timers per animal, image decode). Prefer: one rAF clock driving transforms, fewer
   animated layers, pre-decoded images, pause off-screen/idle animations. Keep the look.
2. In the single on-screen batch also drive Maglev (7 cars, first leg) and Steam + 20-wagon coal for 20 s each in
   Cockpit and Chase; record avg/1% low, route-visible time and take 1 screenshot each into docs/tasks/UI-02-results/.
   If anything is visibly broken (missing model, black screen, stuck at loading) fix it in code.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

