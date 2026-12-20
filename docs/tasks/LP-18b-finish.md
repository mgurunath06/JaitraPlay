# LP-18b - Finish and prove LP-18 (feel and world)

LP-18 was cut off by a rate limit before it finished. Its code is committed as `959c32f` and passes tsc, vitest
(355/355), vite build, pytest and ruff, and it is already live. This card finishes the gaps and produces the proof
the LP-18 card asked for. Read `docs/tasks/LP-18-feel-and-world.md` first; it is the spec. Code: `apps/ui/src/locopilot/`.

IMPORTANT (git): Do NOT run any git command. Leave all changes uncommitted; the operator commits.
IMPORTANT (live game - stricter than before):
- NEVER run `npm run build` without `--outDir`. Its default output `dist/ui` IS the live game. Verify builds with
  `npx vite build --config apps/ui/vite.config.ts --outDir C:/Temp/lp18b-verify --emptyOutDir`.
- Do NOT stop or restart Core and do NOT relaunch anything. The operator relaunches after verifying.
- Live fps and screenshot runs: only if the game is idle (no Electron/JaitraPlay window open and console idle
  > 5 min, `quser`). Use a separate dev/preview instance, never the live window. If not idle, defer and say so.
- Tooling over this account: node is at `C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64` (prepend
  to PATH); core python is `C:\Guru\Learning\JaitraPlay\.venv\Scripts\python.exe`.

## 1. Fill the gaps (check each, implement only what is really missing)
- Cab start lurch: small forward lurch of the cab camera on start (the coupler clunk ripple is already there).
- Cab wipers in Rain (cockpit view), speed tied to rain intensity.
- At dusk/night, headlight, cab, signal and station lights come on automatically (LP-18 section 3). Check each one.
- Horn: confirm press-and-hold (sounds while held, short tap = short blast) and ducking work. Record where
  `apps/ui/public/locopilot/horn.wav` came from and its licence in `docs/ASSETS.md`. If it is not provably
  CC0/CC-BY or self-generated, replace it with one that is (free assets only - never paid).
- Kid boost is `feel.kidBoost = 6.4`; the card's guide was 2.0 to ~3.0. Measure. If the targets (WAP-7 + 12 LHB on
  Plains, 0-60 <= 7 s, 0-100 <= 13 s) are met at a lower value, use the lowest value that meets them. If 6.4 is
  really needed, keep it and explain why. What-if must keep using the real values.

## 2. Proof (the LP-18 "Done when" list)
- 0-60 / 0-100 km/h, real and Kid boost, for WAP-7 + 12 LHB and VB16 (and WDP-4D) on Plains. A headless physics
  measurement is fine.
- Horn latency, tap to sound.
- fps avg and 1%-low in Cockpit + Chase at day, night and rain, at native 1920x1080 (frame-rate rule in AGENTS.md),
  or mark as deferred if the game is not idle.
- 4 screenshots (dawn, day, dusk/night, rain) in `docs/tasks/LP-18-results/`, or deferred.

## Done when
- tsc, vitest, temp-outDir vite build, core pytest and ruff all pass (also mypy on the core if it is set up).
- Result note at `C:\Guru\Learning\_codex\outbox\LP-18b.result.md` in the AGENTS.md format, with a per-item table:
  done / already present / deferred, and every measured number marked verified-live or deferred.
