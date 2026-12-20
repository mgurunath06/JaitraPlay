# AP-01 - Active play: smile / wave / move keeps the game going (soft, never punishing)

Owner queue item 9. Across all games, physical interaction seen by the camera (smile, wave, body movement) sustains
and boosts play: Mimo reacts, occasional bonus stickers. With no interaction the activity gently softens - in Loco
Pilot the train coasts and slowly loses speed (never stops dead, never fails, never scolds). Tap ALWAYS works as the
floor, and if the camera is off/unreliable everything plays exactly as today (owner: camera has been unreliable).
Use the existing face/expression pipeline (gameExpression() from ID-05) and existing pose cues; add a single
"engagement" signal with hysteresis so it doesn't flicker. Parent setting to turn it off. Tests with synthetic signals.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

