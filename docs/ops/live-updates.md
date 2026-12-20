# JaitraPlay live UI updates

Use PowerShell over SSH in the checkout. For the one-time migration, compile the
Electron host with `npm.cmd run electron:build` while the app is closed. If
`releases/current.json` is absent, run the publisher with `-Seed` to copy the
existing UI. Launch normally at the operator's next planned start. A host
already running the old Electron code cannot watch releases.

```powershell
Set-Location C:\Guru\Learning\JaitraPlay
$env:Path = "C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64;$env:Path"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy/windows/publish-ui.ps1
Get-Content releases/current.json
Invoke-RestMethod http://127.0.0.1:8765/api/v1/updates
```

Publish from a tested checkout. The script prepares assets, checks types, builds
a new timestamped UI and checks its entry assets before replacing the pointer.
The launcher never builds. Keep Core sources stable through the switch. Electron
compares their digest at launch and at an accepted update. A changed Core uses
the existing managed restart. For Core-only changes publish a UI too. Electron
host or preload changes need a separate planned host build and relaunch.

To undo the last publication run the following command once.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy/windows/publish-ui.ps1 -Rollback
```

The pointer changes immediately. The running window waits for home, a summary
or 60 seconds idle on a menu. Rollback swaps UI versions only. A failed boot
or renderer crash triggers automatic recovery. Check the remote dashboard's
Live updates card or the endpoint above for running and pending versions,
Core digest, activity and last switch. Before the new Core starts, read
`releases/status.json` for Electron's last report. Check the run's
`diagnostics.jsonl` for `update.rollback`. Retention protects the latest five
verified builds, current, previous, running and pending versions.
