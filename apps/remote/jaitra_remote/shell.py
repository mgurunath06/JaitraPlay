"""Run commands and PowerShell snippets without ever showing a window on the PC."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import subprocess
from typing import Any

CREATE_NO_WINDOW = 0x08000000
POWERSHELL = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"),
                          r"System32\WindowsPowerShell\v1.0\powershell.exe")


class CommandError(RuntimeError):
    pass


def _flags() -> dict[str, Any]:
    if os.name == "nt":
        startup = subprocess.STARTUPINFO()  # type: ignore[attr-defined]
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW  # type: ignore[attr-defined]
        startup.wShowWindow = 0
        return {"creationflags": CREATE_NO_WINDOW, "startupinfo": startup}
    return {}


async def run(args: list[str], timeout: float = 60, cwd: str | None = None,
              stdin: bytes | None = None) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *args, cwd=cwd,
        stdin=asyncio.subprocess.PIPE if stdin is not None else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, **_flags())
    try:
        out, err = await asyncio.wait_for(proc.communicate(stdin), timeout)
    except TimeoutError:
        proc.kill()
        raise CommandError(f"timed out after {timeout:.0f}s: {args[0]}") from None
    return (proc.returncode or 0,
            out.decode("utf-8", "replace"), err.decode("utf-8", "replace"))


async def ps(script: str, timeout: float = 60) -> str:
    """Run a PowerShell script, return stdout; raise on failure."""
    wrapped = ("$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';"
               "[Console]::OutputEncoding=[Text.Encoding]::UTF8;" + script)
    encoded = base64.b64encode(wrapped.encode("utf-16-le")).decode()
    code, out, err = await run([POWERSHELL, "-NoProfile", "-NonInteractive",
                                "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
                               timeout=timeout)
    if code != 0:
        raise CommandError((err or out).strip()[-2000:] or f"exit {code}")
    return out


async def ps_json(script: str, timeout: float = 60) -> Any:
    out = await ps(f"$r = & {{ {script} }}; ConvertTo-Json -InputObject @($r) -Depth 5 -Compress",
                   timeout=timeout)
    text = out.strip()
    if not text:
        return []
    return json.loads(text)


def quote(value: str) -> str:
    """Single-quote a value for PowerShell."""
    return "'" + str(value).replace("'", "''") + "'"
