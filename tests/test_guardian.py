import sys
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import httpx
import pytest

pytest.importorskip("winreg")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "guardian"))
import guardian  # noqa: E402

sys.path.pop(0)


def test_dashboard(monkeypatch):
    monkeypatch.setattr(guardian, "health", lambda: {"PC": {}, "App": {}})
    with ThreadingHTTPServer(("127.0.0.1", 0), guardian.Dashboard) as server:
        worker = Thread(target=server.serve_forever)
        worker.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}"
            with httpx.Client(base_url=url, trust_env=False) as client:
                assert "Guardian" in client.get("/").text
                assert client.get("/api/health").json() == {"PC": {}, "App": {}}
                assert client.get("/", headers={"Host": "example.org"}).status_code == 403
                assert client.get("/other").status_code == 404
                assert client.post("/api/health").status_code == 501
        finally:
            server.shutdown()
            worker.join()


def test_offline_services(monkeypatch):
    monkeypatch.setattr(guardian, "probe", lambda port, path: None)
    monkeypatch.setattr(guardian, "gpu", lambda: {})
    monkeypatch.setattr(guardian, "restart_pending", lambda: "Unknown")
    app = guardian.health()["App"]
    assert app["JaitraPlay"] == app["Ollama"] == "Unreachable"


def test_identity():
    from email.message import Message

    headers = Message()
    allowed = {"owner"}
    check = guardian.identity
    assert check("127.0.0.1", headers, allowed) is None
    headers["Tailscale-User-Login"] = "other"
    assert check("127.0.0.1", headers, allowed) is None
    headers.replace_header("Tailscale-User-Login", "owner")
    assert check("192.168.1.1", headers, allowed) is None
    assert check("127.0.0.1", headers, allowed) == "owner"
    headers["Tailscale-User-Login"] = "owner"
    assert check("127.0.0.1", headers, allowed) is None


def test_authenticated_dashboard(tmp_path, monkeypatch):
    import json

    import guardian_access

    config = {"allowlist": ["owner"], "pin": guardian_access.protect_pin("012345")}
    (tmp_path / "config.json").write_text(json.dumps(config))
    with ThreadingHTTPServer(("127.0.0.1", 0), guardian.Dashboard) as server:
        server.access = guardian.Access(tmp_path)
        worker = Thread(target=server.serve_forever)
        worker.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}"
            auth = ("guardian", "012345")
            with httpx.Client(base_url=url, trust_env=False, timeout=20) as client:
                assert client.get("/").status_code == 403
                client.headers["Tailscale-User-Login"] = "owner"
                assert client.get("/").status_code == 401
                assert "Guardian" in client.get("/", auth=auth).text
                data = client.get("/api/health", auth=auth).json()
                assert data["PC"] and data["App"] and data["Sessions"]
                for _ in range(5):
                    assert client.get("/", auth=("guardian", "111111")).status_code == 401
                assert client.get("/", auth=auth).status_code == 429
                server.access.failures = [t - 901 for t in server.access.failures]
                assert client.get("/", auth=auth).status_code == 200
            log = (tmp_path / "sessions.log").read_text()
            assert "012345" not in log and "111111" not in log
            assert json.loads(log.splitlines()[2])["action"] == "/api/health"
        finally:
            server.shutdown()
            worker.join()
