"""Tests for JaitraPlay Remote (run on any OS; Windows-only calls are faked or skipped)."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture()
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("JAITRA_REMOTE_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("JAITRA_REMOTE_SSH_KEYS", str(tmp_path / "keys"))
    return tmp_path


def make_cfg(tmp: Path):  # type: ignore[no-untyped-def]
    from jaitra_remote.config import Config, hash_pin, save_config

    repo = tmp / "repo"
    repo.mkdir()
    (repo / "config.yaml").write_text("limits:\n  max_software_volume: 0.65\n  session_minutes: null\n")
    cfg = Config(allowed_logins=["owner@example.com"], pin_hash=hash_pin("123456"),
                 session_secret="s" * 64, repo_dir=str(repo),
                 protected_paths=[str(tmp / "protected")], core_url="http://127.0.0.1:9",
                 ollama_url="http://127.0.0.1:9")
    save_config(cfg)
    return cfg


# ------------------------------------------------------------------ pure units


def test_pin_hash_roundtrip() -> None:
    from jaitra_remote.config import hash_pin, valid_pin, verify_pin

    stored = hash_pin("246810")
    assert verify_pin("246810", stored)
    assert not verify_pin("246811", stored)
    assert valid_pin("123456") and not valid_pin("12ab56") and not valid_pin("123")


def test_identity_rules(env: Path) -> None:
    from jaitra_remote.auth import identity

    cfg = make_cfg(env)
    assert identity({"Tailscale-User-Login": "Owner@Example.com"}, "127.0.0.1", cfg) == "owner@example.com"
    assert identity({"Tailscale-User-Login": "stranger@x.com"}, "127.0.0.1", cfg) is None
    assert identity({"Tailscale-User-Login": "owner@example.com"}, "100.64.1.2", cfg) is None
    assert identity({}, "127.0.0.1", cfg) == "local"


def test_token_and_lockout(env: Path) -> None:
    from jaitra_remote.auth import MAX_FAILURES, Guard, make_token, read_token

    cfg = make_cfg(env)
    token = make_token("owner@example.com", cfg, now=1000)
    assert read_token(token, cfg, now=1001) == "owner@example.com"
    assert read_token(token, cfg, now=1000 + 13 * 3600) is None
    assert read_token(token.replace("owner", "other"), cfg, now=1001) is None
    guard = Guard()
    for _ in range(MAX_FAILURES):
        assert not guard.check_pin("000000", cfg)
    assert guard.locked() > 0
    assert not guard.check_pin("123456", cfg)  # locked even with the right PIN


def test_protected_paths(env: Path) -> None:
    from jaitra_remote import files

    cfg = make_cfg(env)
    (env / "protected").mkdir()
    with pytest.raises(files.Forbidden):
        files.write_text(str(env / "protected" / "a.txt"), "x", cfg)
    with pytest.raises(files.Forbidden):
        files.delete(str(env / "protected"), cfg)
    ok = env / "free" / "b.txt"
    ok.parent.mkdir()
    files.write_text(str(ok), "hello", cfg)
    files.write_text(str(ok), "hello2", cfg)
    assert ok.read_text() == "hello2"
    assert any(p.name.startswith("b.txt.bak-") for p in ok.parent.iterdir())
    listing = files.listing(str(ok.parent))
    assert {e["name"] for e in listing["entries"]} >= {"b.txt"}


def test_ssh_keys(env: Path) -> None:
    from jaitra_remote import sshkeys

    key = "ssh-ed25519 " + "A" * 68 + " guru@mumbai"
    assert sshkeys.add_key(key)["result"] == "added"
    assert sshkeys.add_key(key)["result"] == "already present"
    keys = sshkeys.list_keys()
    assert keys[0]["comment"] == "guru@mumbai"
    with pytest.raises(ValueError):
        sshkeys.add_key("not a key")
    sshkeys.remove_key(int(keys[0]["index"]))
    assert sshkeys.list_keys() == []


def test_session_limit_edit(env: Path) -> None:
    from jaitra_remote import jaitraplay

    cfg = make_cfg(env)
    assert jaitraplay.session_limit(cfg) is None
    jaitraplay.set_session_limit(cfg, 45)
    assert jaitraplay.session_limit(cfg) == 45
    assert "max_software_volume: 0.65" in Path(cfg.repo_dir, "config.yaml").read_text()
    jaitraplay.set_session_limit(cfg, None)
    assert jaitraplay.session_limit(cfg) is None


def test_alert_rate_limit() -> None:
    from jaitra_remote.alerts import Monitor

    mon = Monitor(lambda: None)
    assert mon.should_send("disk", now=10_000)
    assert not mon.should_send("disk", now=10_500)
    assert mon.should_send("disk", now=10_000 + 3601)
    assert mon.can_restart(100)


def test_keymap() -> None:
    from jaitra_remote.keymap import vk_for

    assert vk_for("KeyA") == 0x41 and vk_for("Enter") == 0x0D and vk_for("F5") == 0x74
    assert vk_for("Win") == 0x5B and vk_for("", "z") == ord("Z") and vk_for("Nope") == 0


def test_session_log(env: Path) -> None:
    from jaitra_remote.auth import SessionLog

    log = SessionLog(env / "s.log")
    log.write("owner", "login")
    log.write("owner", "terminal", "Get-Process")
    rows = log.tail()
    assert rows[0]["action"] == "terminal" and rows[1]["action"] == "login"


# ------------------------------------------------------------------ HTTP app


async def test_http_flow(env: Path, aiohttp_client) -> None:  # type: ignore[no-untyped-def]
    from jaitra_remote.agent import create_app

    cfg = make_cfg(env)
    original_hash = cfg.pin_hash
    client = await aiohttp_client(create_app(cfg, monitor=False))
    owner = {"Tailscale-User-Login": "owner@example.com"}

    r = await client.get("/api/whoami", headers={"Tailscale-User-Login": "bad@x.com"})
    assert r.status == 403
    r = await client.get("/api/health", headers=owner)
    assert r.status == 401
    r = await client.post("/api/login", json={"pin": "999999"}, headers=owner)
    assert r.status == 401
    r = await client.post("/api/login", json={"pin": "123456"}, headers=owner)
    assert r.status == 200
    r = await client.get("/api/whoami", headers=owner)
    assert (await r.json())["unlocked"] is True
    r = await client.get("/api/health", headers=owner)
    assert r.status == 200
    data = await r.json()
    assert "cpu_pct" in data and data["core"]["up"] is False
    # a session cookie from the owner must not work for a different identity
    r = await client.get("/api/health", headers={"Tailscale-User-Login": "bad@x.com"})
    assert r.status == 403
    r = await client.get("/api/files", params={"path": str(env)}, headers=owner)
    assert r.status == 200
    r = await client.post("/api/files/op", json={"op": "save", "path": str(env / "protected" / "x"),
                                                 "text": "x"}, headers=owner)
    assert r.status == 400
    r = await client.post("/api/jp", json={"action": "set_limit", "minutes": 30}, headers=owner)
    assert r.status == 200
    r = await client.get("/api/sessions", headers=owner)
    actions = [row["action"] for row in await r.json()]
    assert "login" in actions and "POST /api/jp" in actions
    r = await client.get("/", headers=owner)
    assert r.status == 200 and "JaitraPC Remote" in await r.text()
    r = await client.get("/static/app.js", headers=owner)
    assert r.status == 200
    # helper not running -> clear error, not a crash
    r = await client.post("/api/desktop", json={"name": "lock"}, headers=owner)
    assert r.status == 400 and "helper" in (await r.json())["error"]
    r = await client.post("/api/settings", json={"old_pin": "123456", "new_pin": "654321"}, headers=owner)
    assert r.status == 200
    saved = json.loads((Path(os.environ["JAITRA_REMOTE_DIR"]) / "private" / "config.json").read_text())
    assert saved["pin_hash"] != original_hash


async def test_helper_requires_token(env: Path, aiohttp_client) -> None:  # type: ignore[no-untyped-def]
    from jaitra_remote.helper import make_app

    client = await aiohttp_client(make_app("t" * 64))
    r = await client.get("/info")
    assert r.status == 403
    r = await client.get("/info", headers={"X-Helper-Token": "t" * 64})
    assert r.status == 200
