# Windows setup

## Per-user installer

On Windows x64, close the app and stop Core first. If moving from a checkout,
run `.\deploy\windows\uninstall-core.ps1` there to unregister its task.
Setup refuses to replace a task owned by a different path. Review the
[model terms](MODELS.md) before installing, especially the research-only face weights.

Run `JaitraPlay-Setup.exe` as the current user. The unsigned NSIS package
installs in `%LOCALAPPDATA%\Programs\JaitraPlay`. It includes Electron, the
built UI, camera models and uv. Keep internet access available for managed
Python 3.12, the locked Core environment with GPU and voice dependencies,
Vosk and ArcFace. Allow several GB for downloads and the environment.
The installer registers **JaitraPlay Core** for this user at sign-in and
adds **JAITRA Play** to Start and the desktop. No separate Node install is
needed. Ollama remains optional. Enable voice in config.yaml if desired.

Launch the shortcut and check `http://127.0.0.1:8765/api/v1/health` for
`ready`. Confirm the task runs after signing in again. For download failures,
read the installer details and rerun setup. For startup failures check
`%LOCALAPPDATA%\JaitraPlay\logs`. Close the window and stop Core before
updating or removing via **Settings > Apps > Installed apps > JAITRA Play**.
Removal leaves config.yaml, downloaded models, personal data and backups intact.

### Build the installer from source

Use the checkout prerequisites below plus NSIS 3 on PATH. Run from the root
after `npm ci` and Electron installation. Copy the resulting EXE from
`dist-installer` for distribution.

```powershell
npm run build
New-Item -ItemType Directory -Force dist-installer | Out-Null
makensis "/DUV=$((Get-Command uv.exe).Source)" deploy\windows\installer.nsi
```

## Source checkout

Use a normal Windows account with PowerShell, Git, uv, Python 3.12 and Node.js
24.15 or newer in the 24.x series. Install the NVIDIA driver and enable desktop
camera and microphone access in Windows Settings if needed. Run commands from
the repository root. Initial setup needs internet access for packages and models.

## Run without Codex

Keep source, config.yaml, .venv, node_modules and the dist and dist-electron builds
in `C:\Guru\Learning\JaitraPlay`. Put generated installers in `dist-installer\`
and find tuning exports in `.local\exports\`. The desktop shortcut runs
`deploy\windows\start-jaitraplay.ps1` from this checkout. State, backups,
logs and camera models live under `%LOCALAPPDATA%\JaitraPlay`.

Install [Node.js](https://nodejs.org/) for your account. Install uv in PowerShell
and reopen PowerShell before continuing.

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
```

Install [Ollama](https://ollama.com/download/windows) for local questions.
Core uses the tray service and can start it on demand. Override the loopback
address in config.yaml with `ollama_endpoint: "http://127.0.0.1:11434"`.
If the model is missing, Setup shows the pull command. Other configured
providers and offline questions remain available.

```powershell
Get-Command uv, node, npm, ollama
uv python install 3.12
ollama pull qwen3:1.7b
```

If migrating, close the app and stop Core before rebuilding. Check the paths
above and `.venv\pyvenv.cfg`. If the Python home points inside the runner
folder, rename .venv to .venv-old before syncing with the new Python.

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

## Stop using Codex

Disable **JaitraPlay Codex Runner** in Task Scheduler and let any active job
finish. Leave the separate Core task enabled if you use it. Open a fresh
PowerShell, verify the commands above run without runner paths, and launch
from the checkout. Check Setup for the model status. Save any needed cards
or reports, then delete only `C:\Guru\Learning\_codex`. Keep the neighboring
JaitraPlay checkout and the app data folder.
