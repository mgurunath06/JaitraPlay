# JAITRA Play

JAITRA Play runs a local Python core and an Electron desktop app on Windows.
The target PC is jaitrapc with an RTX 3050 and a 27-inch 1440p display.

Follow [Windows setup](docs/WINDOWS_SETUP.md) for installation, updates, diagnostics
and optional voice and face models. After setup, start from PowerShell in the repository root.

```powershell
.\deploy\windows\start-jaitraplay.ps1
```

The launcher waits for Core on 127.0.0.1 port 8765. Closing the window leaves Core available.
For development, start Core with the smoke check in the setup guide, then run
`npm run dev` and `npm run electron:dev` in separate terminals.

See [provider and runner operations](cloud.md) before using network services or submitting cards.
Keep profiles, recordings, logs, local configuration and credentials out of version control.

## Run without Codex

Keep the checkout, config.yaml, builds and shortcuts' target scripts in
`C:\Guru\Learning\JaitraPlay`. Installer output belongs in `dist-installer\`.
Windows keeps personal data in `%LOCALAPPDATA%\JaitraPlay`. Use user installs
of uv, Python, Node.js and Ollama. Follow [Windows setup](docs/WINDOWS_SETUP.md)
to replace any old runner-based environment, then use the launcher above.

## Stop using Codex

Verify a standalone launch first. In Task Scheduler disable **JaitraPlay Codex Runner**.
Wait for active jobs to finish, save any wanted cards or reports, then delete
`C:\Guru\Learning\_codex`. Keep the checkout and Windows app data.
