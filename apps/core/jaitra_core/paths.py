import os
import shutil
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory

import ntsecuritycon
import win32api
import win32con
import win32security as security


def data_root() -> Path:
    return Path(os.environ["LOCALAPPDATA"]) / "JaitraPlay"


def runtime_path(path: Path) -> Path:
    # T-001 configs used repo-relative .local paths. Keep custom locations intact.
    if path.parts[:1] == (".local",):
        return data_root() / path.relative_to(".local")
    return path


def private(path: Path) -> None:
    token = security.OpenProcessToken(win32api.GetCurrentProcess(), win32con.TOKEN_QUERY)
    sid = security.GetTokenInformation(token, security.TokenUser)[0]
    acl = security.ACL()
    flags = win32con.OBJECT_INHERIT_ACE | win32con.CONTAINER_INHERIT_ACE if path.is_dir() else 0
    acl.AddAccessAllowedAceEx(security.ACL_REVISION, flags, ntsecuritycon.FILE_ALL_ACCESS, sid)
    security.SetNamedSecurityInfo(
        str(path), security.SE_FILE_OBJECT,
        security.DACL_SECURITY_INFORMATION | security.PROTECTED_DACL_SECURITY_INFORMATION,
        None, None, acl, None,
    )


def migrate(repository: Path) -> Path:
    root = data_root()
    root.mkdir(parents=True, exist_ok=True)
    marker = root / ".migrated-v1"
    if marker.exists():
        return root
    private(root)
    if (root / "state").exists():
        from jaitra_core.backups import Backups

        Backups(root / "state").snapshot()
    for name in ("state", "models", "logs", "secrets", "voice-samples"):
        source = repository / ".local" / name
        for old in source.rglob("*"):
            new = root / old.relative_to(source.parent)
            if old.is_file() and not old.is_symlink() and not new.exists():
                new.parent.mkdir(parents=True, exist_ok=True)
                with TemporaryDirectory(dir=new.parent) as staging:
                    temp = Path(staging) / old.name
                    shutil.copy2(old, temp)
                    with suppress(FileExistsError):
                        temp.rename(new)  # Windows refuses to replace a concurrent writer.
    marker.touch()
    return root
