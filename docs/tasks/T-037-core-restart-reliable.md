# T-037 core-restart-reliable — Electron's Core restart must never leave Core down

Live 14 Dec 23:27: Electron saw an old Core (pid 14164, gitVersion null), killed it (process.kill) and spawned
`run-core.ps1 -WaitForPrevious`, but no new Core started (core.err.log not even truncated) → "Core build … did not
become ready" after 60 s, app stuck on "Mimo needs a tiny moment". Likely the scheduled task "JaitraPlay Core"'s
powershell kept holding `Local\JaitraPlayCore` so the new launcher's 10 s mutex wait timed out and it exited 0.
Owner fixed it with `schtasks /End /TN "JaitraPlay Core"` + kill run-core powershell + `schtasks /Run`.

Do:
1. Reproduce (Core started by the scheduled task, then Electron forcing a version restart). Find the real cause.
2. Make restart robust: prefer restarting through the scheduled task (`schtasks /End` then `/Run "JaitraPlay Core"`)
   when it exists; a launcher that cannot get the mutex must log why (not silent exit 0) and retry; after the
   wait, if Core is still not up, fall back to `schtasks /Run` once more. Never leave Core down.
3. While waiting, the UI shows "Mimo is waking up…" (T-035), not an error.
4. Tests + live check of the exact sequence above. Don't relaunch if Jaitra may be using it.
Do not touch `apps/remote/` or `deploy/windows/remote/`.
