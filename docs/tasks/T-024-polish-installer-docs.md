# T-024 — Polish, performance, installer and docs
Follow AGENTS.md. Apply directly in the checkout. All suites must pass.
1. Code-split the UI (dynamic import per game and per 3D scene) to remove the >500 kB Vite chunk warning; keep startup fast. Fix the 2 pytest warnings.
2. Playtest hardening from tonight's fixes: add a launcher test for the Electron-missing self-install, the ExitCode handle caching and the PATH refresh; add an enrollment regression test for wide-angle cameras (small, off-centre faces).
3. Windows installer: build a per-user installer (electron-builder NSIS or Inno Setup, no admin) that installs the app, core venv/uv, models (download step), Start-menu/desktop shortcuts and the core logon task, with an uninstaller. Output to `C:\Guru\Learning\_codex\outbox\installer\`. Document it in docs/WINDOWS_SETUP.md.
4. Update the PRD/HLD/LLD (v1.2 change log), README and docs/MODELS.md/ASSETS.md for everything built in T-011..T-023 (Island, driving overhaul, local AI, new games, name-from-box).
5. Result note: installer path and size, the bundle size before and after, and anything left.
