# Windows setup

Use a normal Windows account with PowerShell, Git, uv, Python 3.12 and Node.js
24.15 or newer in the 24.x series. Install the NVIDIA driver and enable desktop
camera and microphone access in Windows Settings if needed. Run commands from
the repository root. Initial setup needs internet access for packages and models.

## Install and launch

```powershell
uv sync --locked --python 3.12 --extra voice
npm ci
node node_modules/electron/install.js
npm run build
.\deploy\windows\start-jaitraplay.ps1
```

Check each command succeeds before continuing. The Electron installer supplies
the executable used directly by the launcher. Core copies the sample configuration
to config.yaml on first start. Keep local edits there. To start Core at sign-in,
run `.\deploy\windows\install-core.ps1`. Undo registration with
`.\deploy\windows\uninstall-core.ps1`.

For offline speech run `.\deploy\windows\setup-voice.ps1`. For face recognition
run `uv run python deploy/scripts/setup_faces.py`. See [model notes](MODELS.md).
For an optional GPU evaluation environment, install MSVC C++ build tools for
InsightFace, then run `.\deploy\windows\setup-face-eval.ps1`. It checks the
driver, CUDA execution and model loading. See [evaluation steps](../deploy/face_eval/STEP_ZERO.md).

## Update and verify

Close the UI and stop the JaitraPlay Core scheduled task if active. If Core was
started manually, sign out and back in with automatic startup disabled to release
its files. Back up config.yaml and %LOCALAPPDATA%\JaitraPlay privately. On a clean
deployment checkout run `git pull --ff-only`, repeat the install commands and
restore the desired sign-in setting. Runner workspaces follow [the card workflow](../cloud.md).

```powershell
.\deploy\windows\smoke-core.ps1
uv run pytest
uv run ruff check .
uv run mypy apps/core/jaitra_core
npm test
npm run build
npm audit
```

The smoke check starts or reuses Core, waits for readiness and returns a snapshot.
It leaves the service running. Run dependency checks with Core stopped if files are locked.

## Troubleshooting

- If startup times out, inspect `$env:LOCALAPPDATA\JaitraPlay\logs\core.err.log`.
  Check `Invoke-RestMethod http://127.0.0.1:8765/api/v1/health` and confirm the
  port belongs to JaitraPlay before restarting Core.
- For a missing window, confirm node_modules\electron\dist\electron.exe exists.
  Repeat the Electron installer and build. The logs folder contains a latest-run
  pointer to the run directory with ui.err.log and, when rebuilt, build.err.log.
- For missing camera assets, check network access and run `npm run setup:camera`.
  Models are cached in %LOCALAPPDATA%\JaitraPlay\models.
- After a launch run `uv run python deploy/scripts/collect-diagnostics.py`.
  Review the local report for personal information before sharing. Redaction is best effort.
