# LP-16 live-rollout (owner-approved: put today's work live tonight)

> AGENTS.md rules. Owner decision: roll out now. LP-14b numbers pass in effect (17/18 views >= 54 1%-low, avg ~57.6 at
> 59.94 Hz vsync); the live app is the old build (Cockpit ~5 fps), so rolling out is strictly better.

1. **Backup first**: copy `%LOCALAPPDATA%\JaitraPlay\state` (and the people/face store) to
   `%LOCALAPPDATA%\JaitraPlay\backups\pre-rollout-<timestamp>\` (additive copy only; this is the one allowed write
   outside the repo). Verify file counts/sizes match.
2. Explain in the result exactly what "managed restart can prune records" means (which table, which retention rule,
   how many rows would go). If it would delete anything other than expired cache/history by design, **disable that
   prune for this restart** and report; never lose face data, profiles, progress, stickers or settings.
3. If JAITRA Play has had no input in the last 2 minutes: close it, `npm.cmd run build`, restart Core via the T-033
   path (run-core.ps1), relaunch JAITRA Play. Confirm `/api/v1/version` == HEAD, questions load (< 500 ms), Camera
   check shows face GPU + pose GPU, Loco Pilot opens a route in < 3 s.
4. Report before/after record counts for every table to prove nothing was lost.
