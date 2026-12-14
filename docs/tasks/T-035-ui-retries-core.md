# T-035 ui-retries-core — the app must ride through a Core restart

## Problem (seen live 14 Dec 23:10)
Setup → Remember people showed "Could not load profiles. Check the local core and reopen." The Core had been
restarted at 22:45 while the window was open; `IdentityRoom.tsx` makes one request and gives up. Both endpoints
(`/api/v1/identity/people`, `/api/v1/identity/jaitra`) answer fine afterwards. Core can now be restarted remotely
(JaitraPlay Remote dashboard, watchdog), so every screen must cope.

## Do
1. Add one shared helper (e.g. `apps/ui/src/app/coreFetch.ts`): retries network errors and 502/503/504 with backoff
   (0.5, 1, 2, 4, 4, 4… s, up to ~45 s total), honours AbortSignal, never retries 4xx.
2. Use it for every Core call in the UI (identity/people, family, backups, album, accuracy, learning, questions,
   health/snapshot polling, settings). While retrying show a calm "Mimo is waking up…" state, not an error;
   show the error text only after the retries run out, with a **Try again** button (no "reopen" advice).
3. When Core comes back with a different version, keep the current screen (no reload loop).
4. Tests: helper unit tests (retry, backoff, abort, no 4xx retry) + IdentityRoom test that succeeds after two
   failed fetches. Then rebuild and relaunch the live app ONLY if nobody is using it (AGENTS.md rule).
5. Live check: with the app open on Setup → Remember people, restart Core
   (`schtasks /End /TN "JaitraPlay Core"` then `/Run`) and confirm the screen recovers by itself.

Do not touch `apps/remote/` or `deploy/windows/remote/`.
