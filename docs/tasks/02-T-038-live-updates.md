# T-038 - Live updates: ship verified builds any time, they land at the next natural break

Owner goal (20 Dec 2026): keep building and shipping while Jaitra plays. A new verified version must never
interrupt a game in progress; it must switch in at the next natural break (end of a run, back on Mimo's Island),
with instant rollback. GAME WORKING IS A MUST.

Code: `apps/ui/electron/` (main.ts, coreStartup.ts, preload.cts), `deploy/windows/start-jaitraplay.ps1`,
`deploy/windows/run-core.ps1`, the UI shell in `apps/ui/src/`, Core in `apps/core/jaitra_core/`.

IMPORTANT (git): Do NOT run any git command. Leave all changes uncommitted; the operator commits.
IMPORTANT (live game): NEVER build into `dist/ui` (it is the live game) - verify builds with
`--outDir C:/Temp/t038-verify`. Do NOT stop/restart Core or relaunch the app. The operator switches over.
Tooling: prepend node `C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64` to PATH; core python is
`C:\Guru\Learning\JaitraPlay\.venv\Scripts\python.exe`.

## 0. Close the unverified-build hole (do this first)
`start-jaitraplay.ps1` rebuilds `dist/ui` at launch when any source file is newer than `dist/ui/index.html`.
That ships half-finished agent edits to Jaitra. Remove auto-rebuild-on-launch for the live app: the launcher
only ever runs an already-published, verified version (section 1). If no published version exists (first
install), fall back to the current `dist/ui` as-is. A dev path (`npm run dev`) may still build.

## 1. Side-by-side versions + one pointer
- Published versions live in `C:\Guru\Learning\JaitraPlay\releases\ui\<version>\` (version = short git sha or a
  timestamp). Keep the last 5, never delete the current or previous one.
- `releases\current.json` = `{ "ui": "<version>", "previous": "<version>", "publishedAt": "..." }`, written
  atomically (temp file + rename).
- A publish script `deploy/windows/publish-ui.ps1`: build into a new `releases\ui\<version>` (never over an
  existing one), run a quick check (index.html + assets present, loads in a hidden window or a static check),
  then flip `current.json`. `-Rollback` flips back to `previous`. Neither touches a running game.
- Electron loads the UI from the version that `current.json` named at window start (not from `dist/ui`).
  Seed the first release from the current `dist/ui` so nothing changes for Jaitra on day one.

## 2. Switch at a natural break, never mid-play
- Electron main watches `current.json`. When it changes, tell the UI "update ready" (preload IPC); do not reload.
- The UI accepts the update only at a natural break: on Mimo's Island home with no activity open, or at an
  activity's own end/summary screen, or after 60 s with no input. Never during a drive, a question, a camera
  enrolment or any activity in progress.
- The switch = reload the window from the new version folder, landing back on Mimo's Island. It should look like
  the island simply refreshing (short fade), with no error screen, no sound glitch and no lost stickers/progress
  (progress lives in Core, so verify it survives a reload).
- If the new version fails to boot (no app-ready signal within 15 s, or a crash), Electron rolls back to
  `previous` automatically, logs it, and keeps Jaitra playing.

## 3. Core updates without going dark
- Most cards are UI-only and need no Core restart. Detect that: if Core's version is unchanged, do nothing.
- When Core changed: `coreStartup.ts` / `run-core.ps1` must restart Core only at a natural break (same rule as
  section 2), and the UI must ride over a short Core gap (retry quietly, keep the current screen, no error page).
  Keep the existing T-037 restart reliability.

## 4. Operator view
- `/api/v1/snapshot` (or a small endpoint) reports: running UI version, pending version, Core version,
  last switch time and result, and whether Jaitra is mid-activity. Show the same on the remote dashboard.

## Done when
- Tests: unit tests for the break-point rule (no switch mid-activity; switch on island/end screen/idle),
  pointer flip + rollback, auto-rollback on failed boot, and no-auto-rebuild in the launcher. All existing
  vitest, tsc, Core pytest, ruff (and mypy if set up) pass; verify build to the temp outDir.
- A real-world check on the live PC only if the game is idle (no Electron window, console idle > 5 min): start a
  separate instance, publish a dummy version mid-activity, show it waits, then switches at the island, then
  rollback works. Otherwise mark it deferred.
- Short operator doc `docs/ops/live-updates.md`: how to publish, roll back, and check status over SSH.
- Result note at `C:\Guru\Learning\_codex\outbox\T-038.result.md` in the AGENTS.md format, listing what was
  verified live vs deferred.
