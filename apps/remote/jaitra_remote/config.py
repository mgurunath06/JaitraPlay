"""Configuration, paths and secret storage for JaitraPlay Remote.

Everything lives under C:\\ProgramData\\JaitraGuardian (SYSTEM + Administrators only). The desktop
helper gets its own sub-folder that the PC owner's user account can also write.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

IS_WINDOWS = os.name == "nt"


def data_dir() -> Path:
    override = os.environ.get("JAITRA_REMOTE_DIR")
    if override:
        return Path(override)
    base = os.environ.get("ProgramData", r"C:\ProgramData")
    return Path(base) / "JaitraGuardian"


def helper_dir() -> Path:
    return data_dir() / "helper"


def log_dir() -> Path:
    return data_dir() / "logs"


# ---------------------------------------------------------------- secrets (DPAPI on Windows)

def protect(text: str) -> str:
    raw = text.encode("utf-8")
    if IS_WINDOWS:
        import win32crypt  # type: ignore[import-not-found]

        blob = win32crypt.CryptProtectData(raw, "JaitraRemote", None, None, None, 0x4)  # LOCAL_MACHINE
        return "dpapi:" + base64.b64encode(blob).decode()
    return "plain:" + base64.b64encode(raw).decode()


def unprotect(value: str) -> str:
    if not value:
        return ""
    kind, _, data = value.partition(":")
    blob = base64.b64decode(data)
    if kind == "dpapi":
        import win32crypt  # type: ignore[import-not-found]

        return win32crypt.CryptUnprotectData(blob, None, None, None, 0)[1].decode("utf-8")
    return blob.decode("utf-8")


# ---------------------------------------------------------------- PIN hashing

def hash_pin(pin: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 200_000)
    return f"pbkdf2${salt.hex()}${digest.hex()}"


def verify_pin(pin: str, stored: str) -> bool:
    try:
        _, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    test = hash_pin(pin, bytes.fromhex(salt_hex)).split("$")[2]
    return hmac.compare_digest(test, digest_hex)


def valid_pin(pin: str) -> bool:
    return pin.isdigit() and 6 <= len(pin) <= 12


# ---------------------------------------------------------------- config file

@dataclass
class SmtpSettings:
    host: str = "smtp.gmail.com"
    port: int = 587
    user: str = ""
    password: str = ""  # protected value
    to: str = ""
    enabled: bool = False


@dataclass
class Config:
    allowed_logins: list[str] = field(default_factory=list)
    pin_hash: str = ""
    session_secret: str = ""
    owner_user: str = ""  # Windows account that plays / logs on, e.g. JAITRAPC\\mguru
    repo_dir: str = r"C:\Guru\Learning\JaitraPlay"
    core_url: str = "http://127.0.0.1:8765"
    ollama_url: str = "http://127.0.0.1:11434"
    listen_port: int = 8788
    helper_port: int = 8789
    screen_fps: int = 6
    screen_quality: int = 60
    screen_max_width: int = 1600
    protected_paths: list[str] = field(default_factory=lambda: [
        r"%OWNER_LOCALAPPDATA%\JaitraPlay\state",
        r"C:\Guru\Learning\_codex\backups",
    ])
    smtp: SmtpSettings = field(default_factory=SmtpSettings)
    alerts: dict[str, Any] = field(default_factory=lambda: {
        "disk_free_pct": 10,
        "gpu_temp_c": 85,
        "daily_summary_hour": 20,
        "watchdog": True,
    })

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Config:
        smtp = SmtpSettings(**data.pop("smtp", {}))
        known = {k: v for k, v in data.items() if k in cls.__dataclass_fields__}
        cfg = cls(**known)
        cfg.smtp = smtp
        return cfg

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


_lock = threading.Lock()


def config_path() -> Path:
    """Private sub-folder: SYSTEM + Administrators only (the user-readable root holds code)."""
    return data_dir() / "private" / "config.json"


def load_config() -> Config:
    path = config_path()
    if not path.exists():
        cfg = Config(session_secret=secrets.token_hex(32))
        save_config(cfg)
        return cfg
    cfg = Config.from_dict(json.loads(path.read_text(encoding="utf-8")))
    if not cfg.session_secret:
        cfg.session_secret = secrets.token_hex(32)
        save_config(cfg)
    return cfg


def save_config(cfg: Config) -> None:
    path = config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with _lock:
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(cfg.to_dict(), indent=2), encoding="utf-8")
        os.replace(tmp, path)


def owner_profile_dir(cfg: Config) -> Path | None:
    """Profile folder of the owner account (SYSTEM has no %LOCALAPPDATA% of its own)."""
    name = cfg.owner_user.split("\\")[-1]
    if not name:
        return None
    path = Path(os.environ.get("SystemDrive", "C:") + "\\") / "Users" / name
    return path


def expand(path: str, cfg: Config) -> str:
    profile = owner_profile_dir(cfg)
    if profile is not None:
        path = path.replace("%OWNER_LOCALAPPDATA%", str(profile / "AppData" / "Local"))
    return os.path.expandvars(path)
