"""Remote file access for the owner. Whole PC is readable; protected folders are never written."""

from __future__ import annotations

import os
import shutil
import string
import time
from pathlib import Path
from typing import Any

from .config import Config, expand

TEXT_LIMIT = 2 * 1024 * 1024


class Forbidden(PermissionError):
    pass


def roots() -> list[str]:
    if os.name == "nt":
        return [f"{d}:\\" for d in string.ascii_uppercase if os.path.exists(f"{d}:\\")]
    return ["/"]


def _norm(path: str) -> str:
    return os.path.normcase(os.path.abspath(path))


def protected(path: str, cfg: Config) -> bool:
    target = _norm(path)
    for item in cfg.protected_paths:
        base = _norm(expand(item, cfg))
        if target == base or target.startswith(base.rstrip("\\/") + os.sep):
            return True
    return False


def check_write(path: str, cfg: Config) -> Path:
    if not path or not os.path.isabs(path):
        raise Forbidden("absolute path required")
    if protected(path, cfg):
        raise Forbidden("this folder is protected (JaitraPlay faces/state or backups); read-only")
    return Path(path)


def listing(path: str) -> dict[str, Any]:
    if not path:
        return {"path": "", "parent": None, "entries": [{"name": r, "dir": True, "size": 0, "mtime": 0}
                                                         for r in roots()]}
    base = Path(path)
    entries = []
    with os.scandir(base) as it:
        for entry in it:
            try:
                st = entry.stat()
                is_dir = entry.is_dir()
            except OSError:
                continue
            entries.append({"name": entry.name, "dir": is_dir, "size": 0 if is_dir else st.st_size,
                            "mtime": st.st_mtime})
    entries.sort(key=lambda e: (not e["dir"], e["name"].lower()))
    parent = str(base.parent) if base.parent != base else ""
    return {"path": str(base), "parent": parent, "entries": entries}


def read_text(path: str) -> str:
    p = Path(path)
    if p.stat().st_size > TEXT_LIMIT:
        raise ValueError("file is larger than 2 MB; download it instead")
    return p.read_text(encoding="utf-8", errors="replace")


def write_text(path: str, text: str, cfg: Config) -> dict[str, Any]:
    p = check_write(path, cfg)
    if p.exists():
        backup = p.with_name(p.name + f".bak-{time.strftime('%Y%m%d-%H%M%S')}")
        shutil.copy2(p, backup)
    p.write_text(text, encoding="utf-8")
    return {"saved": str(p), "bytes": p.stat().st_size}


def mkdir(path: str, cfg: Config) -> dict[str, Any]:
    p = check_write(path, cfg)
    p.mkdir(parents=True, exist_ok=True)
    return {"created": str(p)}


def delete(path: str, cfg: Config) -> dict[str, Any]:
    p = check_write(path, cfg)
    if len(p.parts) <= 2:
        raise Forbidden("refusing to delete a drive or top-level folder")
    if p.is_dir():
        shutil.rmtree(p)
    else:
        p.unlink()
    return {"deleted": str(p)}


def rename(path: str, new_name: str, cfg: Config) -> dict[str, Any]:
    p = check_write(path, cfg)
    if any(c in new_name for c in "\\/:*?\"<>|"):
        raise ValueError("bad name")
    target = check_write(str(p.with_name(new_name)), cfg)
    p.rename(target)
    return {"renamed": str(target)}
