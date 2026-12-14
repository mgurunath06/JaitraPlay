# LP-05 loco-pilot-whatif-replay (needs LP-01, LP-03)

> **Folder rule (hard):** all code, assets, tests and docs go in the normal repo tree at `C:\Guru\Learning\JaitraPlay` (game code `apps/ui/src/locopilot/`, assets `apps/ui/public/locopilot/`, card copy `docs/tasks/`). Create NOTHING under `C:\Guru\Learning\_codex` except the result note. No tools/deps under `_codex`; portable tools go in `JaitraPlay\.tools\`.
> Keep the result note short (AGENTS.md format); Claude reads only that.

After arrival: **replay with ghost trains** (decided: ghosts after the run, not during).
- Run LP-01 what-if in the worker during the arrival animation.
- Replay the route with his train solid and 3–4 alternatives as translucent ghosts on parallel tracks, all in sync;
  side camera so he sees who pulls ahead, who stops on the ghat, who gets the banker.
- Result row (icons + numbers): finish order, time, banker yes/no, top speed. Mimo says the one best lesson line.
- "Try that one" button loads that config into the Yard. Sticker/badge for the engine used. No losing.
Tests: what-if picks correct lesson for the Kasara cases in LP-01 test 1; replay sync within one frame; standard tests.
