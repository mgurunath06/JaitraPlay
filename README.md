# JAITRA Play

JAITRA Play runs a local Python core and an Electron desktop app on Windows.
The target PC is jaitrapc with an RTX 3050 and a 27-inch 1440p display.

## What to try in v1.2

Open Mimo's Island and pick one of seven places. Finish a round to add a sticker.
Try Letter Trace, Count & Drop, a keyboard hunt or a jigsaw at the desk. For
movement games, enable camera play and check the preview in grown-up Setup.
Make Studio offers colouring and music. Story Nook lets a child choose a hero,
place and friend for a new book.

In Road & Rail Town, try Road Trip or Jaitra Express. Change speed with a
brief gesture and rest your arms between commands. Try a night drive, wash
the car or build a track. [Asset notes](docs/ASSETS.md) list the games by place.

In grown-up Setup, open Remember people. Select **+ Name** on an unknown
face, choose an English relationship and save. Keep the face visible during
capture. You can also review family photos and add more views. Profiles,
album learning and backups stay on the PC.

The offline question bank and recent practice history work without Ollama.
For local generation, install Ollama and run `ollama pull qwen3:1.7b`.
See [Models](docs/MODELS.md) for voice, recognition and local AI.

## Installation

For a packaged installation, run `JaitraPlay-Setup.exe` and launch **JAITRA Play**
from Start. The following commands apply to a source checkout.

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
