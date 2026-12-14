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
