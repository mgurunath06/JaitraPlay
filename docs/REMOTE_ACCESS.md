# JaitraPlay Remote — remote health, view and control of JaitraPC

Owner-only remote administration of JaitraPC over Tailscale. No third-party remote-desktop software and
nothing open to the internet.

## How it works
- **Tailscale** (WireGuard) is the private network. The PC is reachable only from devices signed in to
  the owner's Tailscale account. `tailscale serve` publishes the dashboard on the tailnet over HTTPS and
  tells the agent who is calling (`Tailscale-User-Login`).
- **Remote agent** (`apps/remote`, task *JaitraPlay Remote Agent*, runs as SYSTEM from boot): health,
  watchdog, alerts, background administration, files, terminal. Listens on 127.0.0.1:8788 only.
- **Desktop helper** (task *JaitraPlay Remote Helper*, runs hidden as the signed-in user): silent screen
  view, mouse/keyboard control, volume, lock, start JaitraPlay, user logs. 127.0.0.1:8789, token-protected.
- **Login**: allowed Tailscale account + 6–12 digit PIN (5 wrong tries = 15 min lockout), 12 h session.
  Every remote action is written to `C:\ProgramData\JaitraGuardian\logs\sessions.log`.
- **OpenSSH Server**: key-only, firewall allows Tailscale addresses (100.64.0.0/10) only.
- Code and settings live in `C:\ProgramData\JaitraGuardian` (private copy of Python + app), so a broken
  JaitraPlay `.venv` cannot take remote access down. "Update from GitHub" in the dashboard refreshes both.
- Protected (read-only remotely): JaitraPlay `state` (faces, progress) and `_codex\backups`.

## Dashboard
Home (health, alerts, quick actions) · Screen (silent view; optional control) · JaitraPlay (start/close/
restart game and core, session limit, AI model, Ollama models, volume, backups, logs) · System (processes,
services, scheduled tasks, event log, installed apps + winget) · Updates (Windows Update search/install
without restart, pause, restart/shutdown scheduling) · Files (browse, upload, download, edit) · Terminal
(PowerShell as SYSTEM or as the user) · More (network, Defender, storage + temp clean, email alerts,
SSH keys, session log, jobs, PIN/login settings, self-update, Windows client download).

Limits: the Windows sign-in screen and admin (UAC) prompts can't be seen or clicked remotely (use the
Terminal/SSH). Control mode moves the real pointer. Nothing can power the PC on once it is off.

## Setup on JaitraPC (once, at the PC)
1. Double-click `deploy\windows\remote\setup-remote-access.cmd`, approve the admin prompt.
2. Enter your Tailscale login email and choose a PIN.
3. Sign in to Tailscale when the link appears; if asked, enable HTTPS certificates for the tailnet.
4. Autologon window: type your Windows password, click Enable.
5. Read the green/red check at the end (also saved to `tmp\remote-check.txt`).
6. Tailscale admin console → Machines → jaitrapc → **Disable key expiry**.
7. Phone: install Tailscale, sign in, open `https://jaitrapc.<tailnet>.ts.net/`, unlock with the PIN.
8. BIOS: *Restore on AC Power Loss* = *Power On*.

Dry run: `setup-remote-access.ps1 -WhatIf`. Re-run any time; it only fixes what is missing.
Turn off: `remove-remote-access.ps1` (add `-Purge` to delete settings).

## Later, from Mumbai (no help needed in Chennai)
1. Laptop: install Tailscale, sign in with the same account.
2. Open the dashboard → More → Settings → download the Windows client zip; unzip; run
   `JaitraPlay Remote.exe`; enter `jaitrapc.<tailnet>.ts.net`. It stays in the tray and pops alerts.
3. SSH: `ssh-keygen -t ed25519`, paste `id_ed25519.pub` into More → SSH keys, then `ssh <user>@jaitrapc`.
4. Email alerts: More → Alerts → Gmail address + Gmail App Password → Save → Send test email.
5. When all your devices are in, consider Tailscale *Tailnet Lock* (admin console → Settings).
