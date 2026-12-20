# LP-18d - Loco Pilot: kill frame stalls, faster first load, tighter horn

Follow-up to LP-18c (read `C:\Guru\Learning\_codex\outbox\01-LP-18c-finish.result.md` for the baseline table).
Code: `apps/ui/src/locopilot/`. Frame-rate rule (AGENTS.md): avg >= 57, 1% low >= 54, route visible <= 3 s.

1. Frame stalls: several 1% lows are under 54 (worst: Plains rain Chase 35.4, Plains rain Cockpit 42, Konkan
   Cockpit 40.1, Plains night Chase 40.1, HSR Cockpit 45.5). Profile the real app, find the spikes (likely shader
   compiles on first rain/night/fog use, GC from per-frame allocations, texture uploads, weather/time transitions,
   audio node churn) and fix at the cause: pre-warm/compile materials during loading, pool objects, spread uploads
   over frames, avoid per-frame allocation. Keep the realism; adaptive quality is the last resort, not the fix.
2. First load: Plains day cold start 3.6 s to route visible. Get every route <= 3 s cold (lazy-load what is not
   needed for the first frame, cache terrain, pre-warm in the background from the postcard screen).
3. Horn: median 48 ms but 3/15 over 50 ms. Make tap-to-sound reliably < 50 ms (keep the AudioContext running,
   preloaded decoded buffer, start on pointerdown, no async work on the press path). Report p50/p95.
4. Re-run the LP-18c table (all routes, Cockpit/Chase/Movie, day/night/rain) before and after.

IMPORTANT (live game): never build into `dist/ui` or `releases/` and never run `publish-ui.ps1` - Claude verifies
and publishes. Verify builds with `--outDir C:/Temp/<card>-verify`. Do not stop/restart Core or relaunch the app.
Live measurements only from the real console session at native 1920x1080 and only when the game is idle (no
Electron window in the console session, console idle > 5 min); hidden/session-0 runs do not count - else defer.
Tooling: prepend node `C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64` to PATH; core python
`C:\Guru\Learning\JaitraPlay\.venv\Scripts\python.exe`. Free assets only (CC0/CC-BY, credit in docs/ASSETS.md).
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy and a temp-outDir vite build all pass, and the result
note marks every number verified-live or deferred.
