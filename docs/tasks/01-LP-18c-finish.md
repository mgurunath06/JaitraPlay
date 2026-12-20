# LP-18c - Finish what LP-18b left (Loco Pilot feel and world)

LP-18b ran on Claude and was cut off by a usage limit before it wrote a result note. Its partial work is committed
(041ef9d): wipers / feel / sound tests / ASSETS.md changes. The full spec is `docs/tasks/LP-18b-finish.md` (which
points to `docs/tasks/LP-18-feel-and-world.md`). Read both, check every item against the code as it is now,
and do only what is still missing. Code: `apps/ui/src/locopilot/`.

IMPORTANT (live game):
- NEVER build into `dist/ui` (that is the live game). Verify with
  `npx vite build --config apps/ui/vite.config.ts --outDir C:/Temp/lp18c-verify --emptyOutDir`.
- Do NOT stop or restart Core and do NOT relaunch the app. The operator puts builds live.
- fps numbers only count from the real interactive desktop session at native 1920x1080 and only when the game is
  idle (no Electron window in the console session, console idle > 5 min). A hidden/session-0 benchmark does NOT
  count - mark fps as deferred if you cannot measure it for real.
- Tooling: prepend node `C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64` to PATH; core python is
  `C:\Guru\Learning\JaitraPlay\.venv\Scripts\python.exe`.
- Known: `apps/core/tests/test_identity.py::test_profile_survives_new_store_and_can_be_deleted` fails when run as
  guru-admin (ACL owner check) - pre-existing and unrelated; record it, do not change it.

Done when: tsc, vitest, temp-outDir vite build, ruff pass; result note lists each LP-18b item as
done / already present / deferred, with every number (0-60/0-100 real and Kid boost, horn latency, fps) marked
verified-live or deferred.
