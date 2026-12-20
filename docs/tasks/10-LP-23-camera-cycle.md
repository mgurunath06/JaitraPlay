# LP-23 - Outside-view camera cycle (Loco Pilot)

Owner queue item 7. A big, picture-only camera button (and keyboard C) that cycles the outside camera along the train:
behind the engine -> beside coach 3 -> coach 5 -> coach 7 -> ... (every second coach up to the last vehicle, incl.
brake van / last maglev car) -> back to Cockpit. Smooth eased move (~0.6 s), camera stays attached to that vehicle
through curves, gradients and the Pamban spans, never clips into terrain, tunnels or platforms (pull in close in
tunnels). Works for every engine/rake incl. maglev, steam and coal. Mimo says "Coach five!" etc. Keep 60 fps.
Unit tests for the vehicle index sequence and the clip guard.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

