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
