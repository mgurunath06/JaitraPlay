# T-028 remote-guardian — remote health, view and control of JaitraPC from Mumbai

## Why
The owner leaves Chennai tonight (~22:30 IST, 14 Dec) and will run this PC from Mumbai. Nobody technical stays
with the PC. Everything below must work unattended, survive reboots and power cuts, and be invisible to the
child (no tray icons, toasts, popups or sounds from any of it).

## Trust model (do not change)
- No closed third-party remote tools (no TeamViewer/AnyDesk/Chrome Remote Desktop/RustDesk servers).
- Network: **Tailscale** (WireGuard). Nothing listens on the LAN or internet; all Guardian ports bind to
  127.0.0.1 and are published to the tailnet only through `tailscale serve` (HTTPS, tailnet-only, never Funnel).
- Identity: Guardian trusts the `Tailscale-User-Login` header set by `tailscale serve` (requests from loopback only)
  and allows only logins in an allowlist stored on the PC. Extra 6-digit PIN for control actions.
- Shell: built-in Windows **OpenSSH Server**, key-only (password auth off), firewall allows only 100.64.0.0/10.
- No secrets in the repo. Guardian config/secrets in `C:\ProgramData\JaitraGuardian\` (SYSTEM + Administrators only),
  secrets protected with DPAPI (LocalMachine).

## Where things go
- Code: `apps/guardian/` (Python service, own small venv built with the repo's `.tools` uv/Python so a broken app
  `.venv` cannot take Guardian down). Dashboard UI: `apps/guardian/web/` (static, no CDN).
- Windows remote client: `apps/guardian-remote/` (Electron, reuse repo tooling) → portable
  `dist-installer\JaitraGuardian-Remote.exe`.
- Setup scripts: `deploy/windows/remote/`. Docs: `docs/REMOTE_ACCESS.md`. Nothing under `_codex`.

## 1. Guardian service (runs as SYSTEM, starts at boot, restarts on failure, <2% CPU idle)
Health (JSON API + dashboard): CPU %, RAM, disk free per drive, uptime, last boot reason, GPU util/temp/VRAM
(nvidia-smi), CPU temp if available, network/Tailscale state, Windows Update pending-restart flag.
App: JaitraPlay core alive (`http://127.0.0.1:8765`), current game/screen, who is recognised, today's play time,
camera present/working, Ollama alive + loaded model (`127.0.0.1:11434`), last 50 error lines from app logs.
Watchdog: if core is down for >2 min, restart it (max 3 times/hour), log and alert.
Actions (PIN): end current game, restart JaitraPlay, restart Ollama, lock screen, show a short message on screen,
reboot, shut down, cancel pending reboot.
Alerts: email via SMTP (Gmail app password), settings entered **from the dashboard** (so it can be set up later from
Mumbai); test-send button. Alerts: core down after auto-restart, camera missing, disk <10%, GPU >85 °C, Ollama down,
PC rebooted, Windows restart pending, Guardian self-check failure. Rate-limit, daily summary at 20:00 IST.
SSH keys: dashboard page to add/remove public keys in `C:\ProgramData\ssh\administrators_authorized_keys`
(correct ACLs) — this is how the owner adds his Mumbai laptop key later.
Emergency web terminal: PowerShell over WebSocket, PIN-gated, every command logged.
Files: browse/download/upload inside `C:\Guru\Learning` and `%LOCALAPPDATA%\JaitraPlay\logs` (read-only for state).
Never write to `%LOCALAPPDATA%\JaitraPlay\state` (see AGENTS.md).

## 2. Screen helper (runs in the logged-on user's session, hidden, started at logon by scheduled task)
- View-only live screen as JPEG over WebSocket (5–10 fps, adaptive quality), captured **only while a viewer is
  connected**. No visible indicator on the PC.
- Control mode (PIN, explicit toggle): mouse + keyboard via SendInput; on-screen buttons for Ctrl+Alt+Del
  (lock screen instead where not allowed), Win, Alt+Tab, Esc.
- Must not drop JaitraPlay game frame rate noticeably (measure with a game running; report fps before/after).

## 3. Dashboard (mobile-first web) and Windows client
- Web dashboard served by Guardian: Health, App, Screen, Actions, Files, Terminal, SSH keys, Alerts settings.
  Works well on a phone in portrait. Download link for the Windows client.
- Windows client exe: same UI in a window plus tray notifications of alerts, full-screen screen view with keyboard
  capture, drag-drop file transfer. Points at the PC's tailnet name (configurable).

## 4. One-click admin setup (owner runs once today; one UAC prompt) — `deploy/windows/remote/setup-remote-access.cmd`
Idempotent, logs to `C:\ProgramData\JaitraGuardian\setup.log`, `-WhatIf` dry-run mode.
1. Install Tailscale (winget, else official MSI from pkgs.tailscale.com), unattended mode, run as service, GUI not at
   logon; run `tailscale up` and open the sign-in page; then `tailscale serve` for Guardian.
2. Install/enable OpenSSH Server, key-only, firewall rule limited to 100.64.0.0/10, service automatic.
3. Build Guardian venv, register Guardian (SYSTEM at boot) and screen helper (user at logon) scheduled tasks with
   restart-on-failure.
4. Power: sleep/hibernate off on AC, disk sleep off, USB selective suspend off (camera), Wake-on-LAN on if supported.
5. Windows Update: active hours 07:00–23:00, no auto-restart while a user is logged on; restarts only 02:00–04:00.
6. Automatic login for the current user using Microsoft Sysinternals **Autologon** (prompts the owner to type the
   password; never stored in plain text or logged).
7. Ask for the allowlisted Tailscale login (owner's email) and a 6-digit PIN.
8. Print the BIOS step the owner must do manually: "Restore on AC power loss = Power On".
Plus `deploy/windows/remote/check-remote-access.ps1`: green/red list of every item above.

## Tests to run
Unit tests for API, identity-header check (reject missing/unknown login, reject non-loopback), PIN, alert
rate-limit, SSH-key file writer (temp dir), watchdog logic. Run the setup in `-WhatIf` mode. Start Guardian
locally (non-admin, temp config) and hit `/api/health` and the dashboard. Build the Windows client exe.
Plus the standard commands in AGENTS.md. You likely lack admin: do not try to install services — say what you could
not verify.

## Result note extra lines
Exact owner steps for today in order (short), the Guardian URL format, client exe path and size, game fps impact.
