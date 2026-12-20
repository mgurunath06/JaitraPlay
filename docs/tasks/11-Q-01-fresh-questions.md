# Q-01 - Fresh questions in every question game (no repeat within 7 days)

Owner queue item 8. Question games repeat and run out. Build a background question collector in Core:
- Keeps a ready pool per game and per age band (4-5 yrs) of age-appropriate questions with Mimo-voice wording.
- Generates OFFLINE only: via the local LLM already used by the project if available, else a curated bank in the repo
  (seed at least 300 questions across the existing question games; pictures/emoji-first for a pre-reader).
- Every shown question is stamped with last-shown time in game state; anything shown in the last 7 days is excluded.
  If the pool runs low, refill in the background; never block a game or show an error - fall back to the oldest-shown.
- Content safety filter on generated items (age-appropriate, no scary/violent content, correct answers verified by a
  second pass), rejected items logged.
Tests: 7-day exclusion, refill, fallback, safety filter, persistence across Core restart.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

