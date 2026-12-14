"""Access checks for the optional read-only Guardian dashboard."""

import base64
import hashlib
import hmac
import json
import re
import secrets
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(r"C:\ProgramData\JaitraGuardian")


def identity(peer, headers, allowed):
    values = headers.get_all("Tailscale-User-Login", [])
    if peer == "127.0.0.1" and len(values) == 1 and values[0] in allowed:
        return values[0]
    return None


def digest(pin, salt):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 600_000)


def protect_pin(pin):
    if not re.fullmatch("[0-9]{6}", pin):
        raise ValueError("Expected six digits")
    import win32crypt

    salt = secrets.token_bytes(16)
    blob = win32crypt.CryptProtectData(salt + digest(pin, salt), None, None, None, None, 4)
    return base64.b64encode(blob).decode()


class Access:
    def __init__(self, root=ROOT):
        import win32crypt

        config = json.loads((root / "config.json").read_text(encoding="utf-8-sig"))
        users = config["allowlist"]
        if (
            not isinstance(users, list)
            or not users
            or not all(isinstance(user, str) and user.strip() == user and user for user in users)
        ):
            raise ValueError("Invalid allowlist")
        self.allowed = set(users)
        blob = base64.b64decode(config["pin"], validate=True)
        _, data = win32crypt.CryptUnprotectData(blob, None, None, None, 0)
        self.salt, self.expected = data[:16], data[16:]
        self.log = root / "sessions.log"
        self.lock = threading.Lock()
        self.failures = []

    def verify(self, user, authorization, path):
        with self.lock:
            now = time.monotonic()
            if len(self.failures) >= 5 and now - self.failures[-1] < 900:
                status = 429
            elif not authorization:
                status = 401
            else:
                try:
                    scheme, token = authorization.split()
                    credentials = base64.b64decode(token, validate=True).decode("ascii")
                    username, pin = credentials.split(":", 1)
                    valid = (
                        scheme.lower() == "basic"
                        and username == "guardian"
                        and re.fullmatch("[0-9]{6}", pin)
                        and hmac.compare_digest(digest(pin, self.salt), self.expected)
                    )
                except ValueError:
                    valid = False
                if valid:
                    self.failures.clear()
                    status = 200
                else:
                    self.failures = [t for t in self.failures if now - t < 900] + [now]
                    status = 401
            entry = dict(
                time=datetime.now(UTC).isoformat(),
                user=user,
                mode="view",
                action=path,
                status=status,
            )
            with self.log.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(entry) + "\n")
            return status

    def recent(self):
        with self.lock, self.log.open("rb") as stream:
            stream.seek(max(0, stream.seek(0, 2) - 65536))
            lines = stream.read().decode(errors="replace").splitlines()
            return {str(i): line for i, line in enumerate(reversed(lines[-50:]), 1)}


if __name__ == "__main__":
    from getpass import getpass

    login = input("Allowed Tailscale login: ").strip()
    if not login:
        raise SystemExit("Login required")
    pin = getpass("Six-digit PIN: ")
    if pin != getpass("Repeat PIN: "):
        raise SystemExit("PIN mismatch")
    settings = {"allowlist": [login], "pin": protect_pin(pin)}
    with (ROOT / "config.json").open("x", encoding="utf-8") as stream:
        json.dump(settings, stream)
