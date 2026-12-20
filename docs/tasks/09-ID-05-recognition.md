# ID-05 - Recognition: verify continuous learning + emotion, fix gaps

Owner queue item 6. Today recognition is enrolment-based (5 captures, device-local). Owner wants: steady recognition
of Jaitra (no jitter) whether he waves, smiles or shows thumbs up; keeps learning during use (adds good, confident
views over time, never learns from low-confidence or other people); recognises his emotion (happy / neutral / sad /
surprised) and exposes it to games. Read apps/core identity/album/learning code and the UI identity flow; write down
what exists vs missing; implement the missing parts with tests (synthetic embeddings are fine for unit tests). Live
face data lives under the PLAY account, not guru-admin - never copy, export or delete it; any live camera check runs
only in the final on-screen batch and only if the PC is idle, and must not open a visible camera window on top of a game.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

