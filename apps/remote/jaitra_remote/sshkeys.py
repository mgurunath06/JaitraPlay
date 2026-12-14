"""Manage OpenSSH administrator keys so the owner can add his laptop key from the dashboard."""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

KEY_RE = re.compile(r"^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com)"
                    r" [A-Za-z0-9+/=]{40,}( .{0,200})?$")


def key_file() -> Path:
    override = os.environ.get("JAITRA_REMOTE_SSH_KEYS")
    if override:
        return Path(override)
    return Path(os.environ.get("ProgramData", r"C:\ProgramData")) / "ssh" / "administrators_authorized_keys"


def list_keys() -> list[dict[str, str]]:
    path = key_file()
    if not path.exists():
        return []
    out = []
    for index, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines()):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(" ", 2)
        out.append({"index": str(index), "type": parts[0],
                    "comment": parts[2] if len(parts) > 2 else "",
                    "fingerprint": parts[1][-16:] if len(parts) > 1 else ""})
    return out


def _secure(path: Path) -> None:
    if os.name == "nt":
        subprocess.run(["icacls", str(path), "/inheritance:r", "/grant", "*S-1-5-32-544:F",
                        "/grant", "*S-1-5-18:F"], check=True, capture_output=True,
                       creationflags=0x08000000)


def add_key(key: str) -> dict[str, str]:
    key = " ".join(key.strip().split())
    if not KEY_RE.match(key):
        raise ValueError("that does not look like an OpenSSH public key (one line, ssh-ed25519 ...)")
    path = key_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    existing = path.read_text(encoding="utf-8") if path.exists() else ""
    if key.split(" ")[1] in existing:
        return {"result": "already present"}
    with path.open("a", encoding="utf-8", newline="\n") as handle:
        if existing and not existing.endswith("\n"):
            handle.write("\n")
        handle.write(key + "\n")
    _secure(path)
    return {"result": "added"}


def remove_key(index: int) -> dict[str, str]:
    path = key_file()
    lines = path.read_text(encoding="utf-8").splitlines()
    if not 0 <= index < len(lines):
        raise ValueError("no such key")
    removed = lines.pop(index)
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8", newline="\n")
    _secure(path)
    return {"result": "removed", "comment": removed.split(" ", 2)[-1][:80]}
