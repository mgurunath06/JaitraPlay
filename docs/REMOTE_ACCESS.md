# Guardian read-only preview

Remote support is incomplete. Do not rely on this build for unattended recovery.

## Chennai

1. From the checkout run `.venv\Scripts\python.exe apps\guardian\guardian.py` and visit http://127.0.0.1:8787/. Check Health and App. Keep this local-only port private.
2. Preview the optional configuration with `deploy\windows\remote\setup-remote-access.cmd -WhatIf`. This does not install Tailscale, publish ports, change Windows settings or register startup tasks.
3. For an authenticated preview, run the same command without -WhatIf from an administrator PowerShell window. Enter the exact Tailscale login and a new six-digit PIN twice. Setup refuses an existing C:\ProgramData\JaitraGuardian directory. If interrupted, inspect it before retrying. The PIN verifier is salted, hashed and protected with machine DPAPI.
4. Start `.venv\Scripts\python.exe apps\guardian\guardian.py --authenticated` from a console with access to that protected directory. This foreground process stops when closed. It listens only on 127.0.0.1:8788. Direct requests without a login header should return 403.
5. Only use the authenticated listener behind tailnet-only Tailscale Serve HTTPS. Never use Funnel. Local processes can supply headers, so the PIN is also required. Browser username is guardian. Five failed attempts within 15 minutes lock all logins for 15 minutes. Restarting clears the counter. Sessions displays up to 50 recent requests from allowlisted users in sessions.log.
6. Before travel, verify access from a separate signed-in device if an HTTPS endpoint is already configured. Otherwise plan for on-site assistance. The BIOS setting to check is Restore on AC power loss = Power On.

## Mumbai

Install Tailscale on the laptop and sign in with the allowlisted account. If independently configured and verified, open https://<machine>.<tailnet>.ts.net/ using the actual Serve hostname. Use a private browser window and close it afterward to discard cached credentials. There is no client download, SSH key enrollment or remote control in this preview. Tailnet Lock is a separate owner-managed step. Plan recovery before enabling it.

---

# Guardian local diagnostics

This partial build runs in a visible console on JaitraPC. It provides no remote
access. Anyone on the PC can read the local snapshot. Keep it on loopback and
do not publish it through a proxy. There is no login or PIN.

From the repository root in PowerShell, run the first two commands only if
the separate environment is missing.

```powershell
.tools\bin\uv.exe venv .tools\guardian28 --python 3.12
.tools\bin\uv.exe pip install --python .tools\guardian28\Scripts\python.exe psutil==7.2.2
.tools\guardian28\Scripts\python.exe apps\guardian\guardian.py
```

Open http://127.0.0.1:8787/ and select Refresh for another reading.
The JSON snapshot is at /api/health. Press Ctrl+C in the console to stop.

The adapter check reports only the local interface status. It cannot confirm
tailnet connectivity. Restart pending checks Windows Update and component
servicing registry flags. A missing GPU reading can mean nvidia-smi is unavailable.
