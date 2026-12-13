# T-001 — First run of JaitraPlay on Windows

## Goal
JaitraPlay starts on this Windows PC from one double-click, shows the child home screen fullscreen on the
monitor, and the core reports healthy. Smallest changes that achieve this; the full Windows redesign
(service, desk/room modes, Ubuntu removal) comes in later cards.

## Scope
1. Use the T-000 findings in `C:\Guru\Learning\_codex\outbox\T-000-windows-baseline.result.md` if present.
2. Fix only what blocks start-up on Windows (paths, permissions, config defaults, scripts).
   Keep camera and voice optional and off by default; tap-only play must work.
3. Add `deploy/windows/start-jaitraplay.ps1` that:
   - creates `config.yaml` from the example on first run if missing (runtime data under `.local/state`);
   - starts the core (`uv run jaitra-core`) hidden, at below-normal priority, and waits for
     `GET http://127.0.0.1:8765/api/v1/health` to be ready (timeout 60 s, clear message on failure);
   - builds the UI if `dist/ui` is missing or older than `apps/ui/src`, then launches the packaged-mode
     Electron app (not the Vite dev server);
   - stops the core when Electron exits;
   - writes logs to `.local/logs/run-<timestamp>/`.
4. Add a desktop shortcut "JAITRA Play" for the current user pointing at that script (hidden PowerShell window).
5. Launch it once yourself, confirm the core health endpoint is ready and the Electron process stays up for
   at least 30 seconds, then close it cleanly. Note anything you could not verify visually.
6. Tests: all suites from AGENTS.md. New script logic that can be unit-tested should be.

## Out of scope
Windows service, desk/room modes, UI sizing, deleting Ubuntu files, docs revision.

## Result note extras
State the exact way the user starts the app, and whether the window appeared fullscreen.
