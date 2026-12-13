# Windows provider and runner operations

See [Windows setup](docs/WINDOWS_SETUP.md) for installation, launch, updates,
log locations and troubleshooting. Core runs locally. Provider checks can send
requests to configured services and consume quota.

## Provider checks

Keep provider profiles in the private .claude directory and the ElevenLabs key
in %LOCALAPPDATA%\JaitraPlay\secrets\elevenlabs.env. Never commit credentials
or include them in a task card or report.

Run `.\deploy\windows\check-provider-health.ps1` from the repository root.
The activity guard can skip an idle or already healthy session. Use `-Force`
only for an intentional live probe. A completed manual check writes
provider-health-manual.json under %LOCALAPPDATA%\JaitraPlay\state.
Core maintains provider-health.json separately. On failure, check local profile
configuration, connectivity and provider availability before retrying.

## Codex runner

1. Place one Markdown card per task in C:\Guru\Learning\_codex\inbox.
   The runner moves the active card to running. Use status.cmd to inspect progress.
2. Confirm the checkout is on windows-migration. Codex follows AGENTS.md,
   copies the card into docs/tasks, implements it and runs the listed checks.
3. Codex leaves changes uncommitted and writes the result to outbox as
   <card-id>.result.md. The runner handles commit, push and archiving in done.
4. Review status, counts, problems and questions before the next dependent task.
   If the target branch is unavailable, reconcile any outbox patches in card order
   on the intended branch before resuming. Keep full logs on the PC.
