# UI-01 - Delight pass: Mimo's Island home, car & train menus, sticker rewards

Owner feedback (20 Dec 2026). For a 4-year-old pre-reader: pictures first, big targets, no reading needed, Mimo
voices names. Must still hold the frame-rate rule. Code: `apps/ui/src/` (home/hub, menus, stickers).

1. Home / Mimo's Island: fill the whole screen (no dead margins at 1920x1080 and 2560x1440); make it alive - a
   train running the island loop, drifting clouds, water shimmer, Mimo waving and reacting to taps, a few animals.
   Game places become bigger, beckoning nodes (gentle bob/glow). A big, prominent "Play today's adventure" button.
2. Car and train menus: today they are vertical, scrolling and misaligned. Redesign as one screen, no scrolling,
   large picture cards in a grid or carousel with arrows, aligned, tap anywhere on a card, Mimo says the name.
3. Stickers / rewards:
   - Big celebration right after each play: the sticker flies into the book, sound, Mimo cheers.
   - Always-visible progress toward the next unlock (picture-based, e.g. filling path/jar), on home and end screens.
   - Sticker book is picture-first (show the stickers themselves, not "x3" counts), with a big always-reachable entry.
   - Fix the "Sticker book offline" bug: find the root cause (Core endpoint, retry, startup race) and fix it; the
     book must work right after app start and after a Core restart.
4. Must keep working with the live-update break rule (`apps/ui/electron/preload.cts` decides home / summary /
   menu / busy from CSS selectors) - if you rename or restructure the island, end screens or menus, update those
   selectors and the liveUpdates tests so home and summary are still detected.
5. Screenshots before/after of home, car menu, train menu, sticker book, reward moment in `docs/tasks/UI-01-results/`.

IMPORTANT (live game): never build into `dist/ui` or `releases/` and never run `publish-ui.ps1` - Claude verifies
and publishes. Verify builds with `--outDir C:/Temp/<card>-verify`. Do not stop/restart Core or relaunch the app.
Live measurements only from the real console session at native 1920x1080 and only when the game is idle (no
Electron window in the console session, console idle > 5 min); hidden/session-0 runs do not count - else defer.
Tooling: prepend node `C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64` to PATH; core python
`C:\Guru\Learning\JaitraPlay\.venv\Scripts\python.exe`. Free assets only (CC0/CC-BY, credit in docs/ASSETS.md).
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy and a temp-outDir vite build all pass, and the result
note marks every number verified-live or deferred.

## On-screen test budget (owner, 20 Dec - overrides anything above)
- Do all work, unit tests and builds first with NO app windows on the screen (vitest/jsdom, temp-outDir builds).
- Then ONE short on-screen batch at the very end, total <= 5 minutes: open the app once, capture the screenshots
  and a single 20-second fps check on the island and one menu, close it. Do not relaunch the app per screen or per
  route, no repeated before/after loops.
- Before starting and between steps of that batch, check console input (`quser` idle and last-input time); if
  anyone has touched the PC in the last 5 minutes, or input happens during the batch, close the window at once and
  mark the on-screen items deferred. Never leave a test window open.
