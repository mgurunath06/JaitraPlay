"""Who may use the dashboard: Tailscale identity allowlist + PIN, then a signed session cookie."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

from .config import Config, log_dir, verify_pin

COOKIE = "jr_session"
SESSION_HOURS = 12
MAX_FAILURES = 5
LOCKOUT_SECONDS = 15 * 60
LOOPBACK = {"127.0.0.1", "::1"}


def identity(headers: dict[str, str] | object, remote: str | None, cfg: Config) -> str | None:
    """Return the allowed login for this request, or None.

    Requests reach Guardian only on loopback. `tailscale serve` strips any client-supplied
    Tailscale-User-* headers and sets its own, so the header is trustworthy on loopback.
    Requests made on the PC itself (no header) are allowed as "local" and still need the PIN.
    """
    if remote not in LOOPBACK:
        return None
    login = (headers.get("Tailscale-User-Login") or "").strip().lower()  # type: ignore[attr-defined]
    if not login:
        return "local"
    allowed = {x.strip().lower() for x in cfg.allowed_logins}
    return login if login in allowed else None


@dataclass
class Guard:
    failures: deque[float] = field(default_factory=deque)

    def locked(self) -> int:
        now = time.time()
        while self.failures and now - self.failures[0] > LOCKOUT_SECONDS:
            self.failures.popleft()
        if len(self.failures) >= MAX_FAILURES:
            return int(LOCKOUT_SECONDS - (now - self.failures[0])) + 1
        return 0

    def check_pin(self, pin: str, cfg: Config) -> bool:
        if self.locked():
            return False
        if cfg.pin_hash and verify_pin(pin, cfg.pin_hash):
            self.failures.clear()
            return True
        self.failures.append(time.time())
        return False


def make_token(login: str, cfg: Config, now: float | None = None) -> str:
    expires = int((now or time.time()) + SESSION_HOURS * 3600)
    body = f"{login}|{expires}"
    sig = hmac.new(cfg.session_secret.encode(), body.encode(), hashlib.sha256).hexdigest()
    return f"{body}|{sig}"


def read_token(token: str | None, cfg: Config, now: float | None = None) -> str | None:
    if not token:
        return None
    try:
        login, expires, sig = token.rsplit("|", 2)
    except ValueError:
        return None
    body = f"{login}|{expires}"
    good = hmac.new(cfg.session_secret.encode(), body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(good, sig):
        return None
    if int(expires) < (now or time.time()):
        return None
    return login


class SessionLog:
    """Append-only record of every remote session and action, kept on the PC."""

    def __init__(self, path: Path | None = None) -> None:
        self.path = path or (log_dir() / "sessions.log")

    def write(self, who: str, action: str, detail: str = "") -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        entry = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "who": who, "action": action,
                 "detail": detail[:500]}
        with self.path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry) + "\n")

    def tail(self, count: int = 200) -> list[dict[str, str]]:
        if not self.path.exists():
            return []
        lines = self.path.read_text(encoding="utf-8", errors="replace").splitlines()[-count:]
        out = []
        for line in reversed(lines):
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        return out
