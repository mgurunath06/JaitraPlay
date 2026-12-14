# T-028b remote-support-tool — owner's remote administration of his own PC (replaces the rest of T-028)

## Context (read first)
- JaitraPC is the **owner's own home PC**. The owner (Gurunath, the administrator and the only adult user) is the
  person who will connect remotely. The only other user is his 4-year-old son, who plays JaitraPlay on it.
- The owner leaves the city tonight and needs to support this PC remotely (health checks, fixing the app,
  restarts, updates) because nobody technical stays with it. This is a standard remote-support / remote-admin
  tool for the owner's own machine, like Windows Admin Center + Quick Assist, but self-hosted.
- T-028 delivered a local health page (`apps/guardian/`). Extend it. Keep everything T-028 built.

## Transparency rules (required)
- While a remote viewer is connected, show a small **visible indicator** on the PC screen: a 12 px coloured dot in
  the top-right corner (blue = viewing, orange = controlling), always on top, click-through. It is not hidden.
- Keep an on-PC log of every remote session (who, when, view/control, actions) at
  `C:\ProgramData\JaitraGuardian\sessions.log`, viewable in the dashboard.
- No popups, sounds or tray balloons (they would only confuse a 4-year-old), but the dot is mandatory.
- All access is authenticated (Tailscale identity allowlist + PIN), encrypted, and tailnet-only.

## Security model (do not change)
- Network: **Tailscale**. Guardian binds to 127.0.0.1 only and is published to the tailnet with `tailscale serve`
  (HTTPS, tailnet-only, never Funnel).
- Identity: accept the `Tailscale-User-Login` header only on requests from loopback (set by `tailscale serve`),
  and only for logins in an allowlist in `C:\ProgramData\JaitraGuardian\config.json`. Reject everything else.
- PIN (6 digits, hashed, lockout after 5 failures/15 min) required for control, actions, terminal, files, SSH keys.
- Shell: built-in Windows **OpenSSH Server**, key-only, firewall limited to 100.64.0.0/10.
- Secrets never in the repo; DPAPI (LocalMachine) under `C:\ProgramData\JaitraGuardian\` (SYSTEM + Administrators).

## Build
1. **Guardian service** (extends T-028): runs as a Windows service/scheduled task at boot as SYSTEM, restart on
   failure, <2% CPU idle. Adds: identity + PIN; camera present; current game, recognised person and today's play time
   from core `127.0.0.1:8765`; last 50 app log errors; watchdog (core down >2 min → restart, max 3/hour); actions
   (end game, restart JaitraPlay, restart Ollama, lock screen, show message, reboot, shut down, cancel reboot);
   email alerts via SMTP with settings entered in the dashboard + test button (core down, camera missing, disk <10%,
   GPU >85 °C, Ollama down, rebooted, restart pending), rate-limited, 20:00 IST daily summary; SSH public-key manager
   for `C:\ProgramData\ssh\administrators_authorized_keys` with correct ACLs; file browse/download/upload within
   `C:\Guru\Learning` and app logs (never write `%LOCALAPPDATA%\JaitraPlay\state`); PIN-gated PowerShell web
   terminal with every command logged.
2. **Session helper** (user session, started at logon): screen view as JPEG over WebSocket (5–10 fps adaptive),
   captured only while a viewer is connected; control mode via SendInput with buttons for Win, Alt+Tab, Esc,
   Lock; draws the indicator dot. Measure JaitraPlay fps impact with a game running.
3. **Dashboard**: mobile-first, tabs Health, App, Screen, Actions, Files, Terminal, SSH keys, Alerts, Sessions.
4. **Windows client** `apps/guardian-remote/` (Electron) → `dist-installer\JaitraGuardian-Remote.exe`: same UI,
   tray alerts, full-screen view with keyboard capture, drag-drop file transfer, configurable tailnet host.
5. **Setup for the owner to run himself** (you only write and dry-run it; do not run it for real):
   `deploy/windows/remote/setup-remote-access.cmd` (+ .ps1), self-elevating with one UAC prompt, idempotent, logged,
   `-WhatIf` mode: install Tailscale (winget, else official MSI from pkgs.tailscale.com) as unattended service →
   `tailscale up` sign-in → `tailscale serve` for Guardian; enable OpenSSH Server key-only + firewall rule; build
   Guardian venv and register the service and helper; power: no sleep/hibernate on AC, USB selective suspend off;
   Windows Update active hours 07:00–23:00, no auto-restart while logged on; optional automatic sign-in with
   Microsoft Sysinternals Autologon (owner types the password); ask allowlisted login + PIN; print the BIOS step
   "Restore on AC power loss = Power On". Plus `check-remote-access.ps1` (green/red per item).
6. `docs/REMOTE_ACCESS.md`: owner steps today (Chennai) and later (Mumbai laptop: install Tailscale, sign in,
   download client, add SSH key via dashboard, enable Tailnet Lock).

## Tests
Unit: identity header (missing/unknown/non-loopback rejected), PIN + lockout, session log, alert rate-limit,
SSH key writer (temp dir), watchdog, file path jail. Setup `-WhatIf`. Start Guardian + helper non-admin with temp
config; hit `/api/health`, dashboard, screen WebSocket (one frame) and confirm the dot appears during viewing.
Build the client exe. Plus the standard AGENTS.md commands. Report anything you could not verify.

## Result note extra lines
Owner steps today in order, Guardian URL format, client exe path + size, game fps with/without viewer.
