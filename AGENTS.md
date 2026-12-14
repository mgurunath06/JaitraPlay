# AGENTS.md — working rules for Codex on JaitraPlay

Claude is the architect and reviewer. Codex is the implementer and tester. Claude does not read code
or logs by default, so your result note is the only thing reviewed. Keep it accurate and short.

## Environment
- Machine: Windows PC `jaitrapc` (Ryzen 5 5500, RTX 3050 6 GB). Repository: `C:\Guru\Learning\JaitraPlay`.
- The product is moving from an Ubuntu TV appliance to this Windows PC with a 27" 1440p monitor.
  Plans: `docs/tasks/` cards. Ubuntu support is being removed; do not add Linux-only code.
- Task cards arrive in `C:\Guru\Learning\_codex\running\`. Copy the card into `docs/tasks/` in the repo.

## How to work a card
1. Read the card fully. Do only what is in scope. Do not change product behaviour outside it.
2. Apply your changes directly in the checkout. Do not deliver patches or work in copies under _codex\tools unless a card says so. The current branch is fine; the runner moves the changes to windows-migration when it commits. Do not run git commands that write (branch,
   commit, push, checkout); the runner commits and pushes after you finish.
3. Implement. Prefer small, readable changes that match the existing code style.
4. Run every test command the card lists, and also, unless the card says otherwise:
   `uv run pytest`, `uv run ruff check .`, `uv run mypy apps/core/jaitra_core`, `npm test`, `npm run build`.
   Fix failures you caused. If a failure is pre-existing or environmental, record it, do not hide it.
5. Leave changes uncommitted. Keep checkout shortcuts, portable tools and caches under `.tools\`.
   Put installer output in `dist-installer\`. Reserve the runner outbox for reports.
6. Write the result note (format below) to the path given in your instructions.

## Result note format (30 lines maximum)
```
# <card-id> result
- status: DONE | PARTIAL | BLOCKED | FAILED
- branch: windows-migration   (runner commits)
- tests: core <pass>/<total>, ui <pass>/<total>, ruff ok|n issues, mypy ok|n errors, build ok|fail
- changed: <n files> — key files: <paths>
## What was done
- <3-8 bullets, facts only>
## Problems / pre-existing failures
- <bullets, or "none">
## Questions for Claude
- <bullets, or "none">
```
No pasted logs or code in the note. Full logs stay on the PC.

## Never
- Never delete, reset, truncate or overwrite anything under %LOCALAPPDATA%\JaitraPlay\state (people, face album, jaitra.db) or its backups — not in code, tests, scripts or cleanup. Tests use temp dirs only. Any schema/model migration must back up first, be additive, and keep the old file until the new one is verified.
- Store secrets in the repo; `.claude/settings*.json` and `.local/` stay untracked.
- Delete user data under `.local/state`.
- Run destructive git commands (`reset --hard`, force push) on `main`.

## Token economy and one-shot quality (owner rule)
- Plan once, then write each file complete and correct the first time; avoid rewrite loops and trial-and-error edits.
- Read only the files the card needs (use search/grep for exact spots, not whole-folder dumps); do not re-read files you just wrote.
- Run the targeted tests first; run the full suite once at the end. Do not paste long logs into your context — grep for failures.
- Keep reasoning and messages brief; no restating the card. Result note stays within the 30-line format.
- If a fix fails twice the same way, stop and record it under "Questions for Claude" instead of looping.

## Loco Pilot frame-rate rule (owner, hard)
- Every LP-* change must run at the display's full refresh with no visible stalls at native resolution on every
  route and camera (cockpit, outside, movie), measured in the real Electron app, plus the route visible within 3 s.
  The ViewSonic runs at 59.94 Hz with vsync, so the gate is **avg >= 57 fps and 1% low >= 54 fps** ("60+" means
  never below the refresh rate; an average of 60+ is physically impossible on this display). Never revert a change
  that meets this gate.
- Measure before and after, put the table in the result note. If a change breaks this, fix it or revert it in the
  same card — never ship a regression. Adaptive quality may lower resolution scale/shadows/vegetation, never the physics rate.

## Real-world testing without the sandbox (owner, 14 Dec 2026)
All cards run without the sandbox so you can verify on the real PC: launch the real app, use the camera, GPU,
Core on 127.0.0.1:8765 and the owner's live data read-only. You must test real scenarios, not only mocks, and say
in the result what was verified live vs simulated. Guardrails (hard):
- Write only inside the JaitraPlay repo and `.tools\`, plus Electron/temp caches. Read-only everywhere else.
- Never delete, overwrite or move face data, embeddings, anchors, backups or %LOCALAPPDATA%\JaitraPlay\state;
  take a timestamped backup before any additive change there.
- Never touch other apps, Windows settings, scheduled tasks (except restarting the JaitraPlay Core/app), the runner,
  credentials, or anything outside this project. No installs outside `.tools\`.
- Close every window/process you start. If Jaitra might be using the PC (app in the foreground with activity in the
  last 2 min), do not restart the app or take over the camera; test later in the card or report it.
