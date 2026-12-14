# T-029 small-fixes

1. AI model default: make `qwen3:1.7b` the default again (same 28/30 pass rate as 4b, half the time, leaves GPU
   room for face recognition). Resolution order: saved choice → qwen3:1.7b → smallest eligible qwen3 → built-in
   questions. Keep qwen3:4b installed and selectable in Setup → Learning → AI model. Update tests and docs.
2. Desktop shortcut: put `JAITRA Play.lnk` (from `.tools\JAITRA Play.lnk`, target = the checkout) on the current
   user's desktop. If the sandbox blocks it, add a step to `deploy/windows/remote/setup-remote-access.ps1` instead
   and say so.
3. Restart JaitraPlay core so it runs on the rebuilt `.venv` and `.tools` Python (T-026 left the old process running).
   Confirm `http://127.0.0.1:8765` is ready after restart and report which python.exe path the core process uses.

Run the standard AGENTS.md tests.
