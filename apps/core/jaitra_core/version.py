import re
import subprocess
from pathlib import Path


def git_version(root: Path) -> str | None:
    try:
        if (root / ".git").exists():
            version = subprocess.check_output(
                ["git", "rev-parse", "HEAD"],
                cwd=root,
                text=True,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                timeout=3,
            )
        else:
            version = (root / "dist-electron" / "core-version.txt").read_text(encoding="ascii")
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None
    version = version.strip()
    return version if re.fullmatch(r"[0-9a-f]{40}", version) else None
