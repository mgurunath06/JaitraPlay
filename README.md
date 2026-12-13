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
