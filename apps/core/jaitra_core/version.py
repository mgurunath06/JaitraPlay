import hashlib
import re
import subprocess
from pathlib import Path


def core_version() -> str:
    folder = Path(__file__).parent
    digest = hashlib.sha256()
    for source in sorted(folder.rglob("*.py")):
        digest.update(source.relative_to(folder).as_posix().encode())
        digest.update(source.read_bytes())
    return digest.hexdigest()[:16]


if __name__ == "__main__":
    print(core_version())


SHA = re.compile(r"[0-9a-f]{40}")


def _read_head(root: Path) -> str | None:
    """Read the checked-out commit straight from .git (git.exe is often not on PATH)."""
    git = root / ".git"
    head = (git / "HEAD").read_text(encoding="ascii").strip()
    if SHA.fullmatch(head):
        return head
    match = re.fullmatch(r"ref:\s*(\S+)", head)
    if not match:
        return None
    ref = match.group(1)
    loose = git.joinpath(*ref.split("/"))
    if loose.exists():
        value = loose.read_text(encoding="ascii").strip()
        if SHA.fullmatch(value):
            return value
    packed = git / "packed-refs"
    if packed.exists():
        for line in packed.read_text(encoding="ascii").splitlines():
            if line.endswith(f" {ref}") and SHA.fullmatch(line.split(" ")[0]):
                return line.split(" ")[0]
    return None


def git_version(root: Path) -> str | None:
    try:
        if (root / ".git").exists():
            version = _read_head(root)
            if version is None:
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
    return version if SHA.fullmatch(version) else None
