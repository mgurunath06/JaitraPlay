# T-005 — Always-on, low-footprint core and polished launcher

## Context
Decision: the core runs always-on in the background but must never slow other apps. The app is launched on
demand from a shortcut. Ubuntu/systemd is going away. You cannot register tasks or services from your
sandbox, so produce scripts the owner runs once, and make them idempotent.

## Scope
1. **Idle manager in the core:** start lightweight; load the GPU recognition model, voice model and question
   bank refill only when the UI connects; unload after 10 min idle (configurable). Process priority is
   below-normal. Expose memory, CPU and loaded state in `/api/v1/health`. The provider health checks move
   from the systemd timer into an in-process scheduler gated on recent activity (same rules as today).
2. **Background start:** `deploy/windows/install-core.ps1` registers a per-user scheduled task
   "JaitraPlay Core" (at logon, hidden, below-normal, restart on failure, no admin), and
   `uninstall-core.ps1` removes it. If the core isn't running, `start-jaitraplay.ps1` (from T-001) starts it
   itself.
3. **Launcher polish:** `start-jaitraplay.ps1` shows a small branded splash while it waits, gives a
   friendly error if the core isn't ready within 60 s, and no longer stops an always-on core on exit.
   Recreate `JAITRA Play.lnk` (icon: the JL logo converted to .ico) in `<runner>\outbox`.
4. **Paths:** runtime data under `%LOCALAPPDATA%\JaitraPlay` (state, logs, models) with a one-time
   migration from `.local/`. Replace POSIX file-mode logic with Windows ACL (owner-only) and fix the
   related test.
5. Tests for the idle manager, scheduler gating and path migration. All suites.
