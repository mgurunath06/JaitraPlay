import json
import os
import time
from unittest.mock import Mock

from fastapi.testclient import TestClient
from jaitra_core.api.app import create_app
from jaitra_core.config.models import PathsConfig, VoiceConfig
from jaitra_core.paths import migrate
from jaitra_core.providers import healthcheck
from jaitra_core.runtime import CoreRuntime


def test_idle(config, repository_root):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.faces.start = Mock()
    runtime.voice.start = Mock()
    runtime.idle.seconds = 1
    with TestClient(create_app(runtime)) as client:
        def health():
            return client.get("/api/v1/health").json()

        initial = health()
        assert initial["ready"] and initial["memoryBytes"] > 0 and initial["cpuPercent"] >= 0
        assert not any(initial["loaded"].values())
        for _ in range(2):
            client.get("/api/v1/snapshot")
        runtime.faces.start.assert_not_called()
        client.get("/api/v1/snapshot?connect=true")
        assert not runtime.provider_availability.activity_path.exists()
        time.sleep(0.6)
        runtime.idle.touch()
        time.sleep(0.6)
        assert health()["loaded"]["questionBank"]
        runtime.voice.start.assert_called_once()
        time.sleep(0.7)
        assert not any(health()["loaded"].values())
        runtime.idle.touch()
        assert runtime.faces.start.call_count == 2
    assert not runtime.question_bank.running


def test_scheduler(tmp_path, monkeypatch):
    check = Mock(return_value={"healthy": True})
    monkeypatch.setattr(healthcheck, "check_directory", check)
    scheduler = healthcheck.HealthScheduler(tmp_path, tmp_path, tmp_path)
    activity = tmp_path / "app-activity"
    status = tmp_path / "question-provider-status.json"
    scheduler.tick()
    activity.touch()
    os.utime(activity, (1, 1))
    scheduler.tick()
    recent = time.time() - 1
    os.utime(activity, (recent, recent))
    status.write_text(json.dumps({"available": True}))
    scheduler.tick()
    check.assert_not_called()
    status.write_text("{}")
    scheduler.tick()
    check.assert_called_once()
    assert json.loads((tmp_path / "provider-health.json").read_text())["healthy"]


def test_migration(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "appdata"))
    old = tmp_path / ".local"
    for name in ("models", "logs", "state"):
        (old / name).mkdir(parents=True)
        (old / name / "item").write_bytes(b"old")
    existing = tmp_path / "appdata/JaitraPlay/state/item"
    existing.parent.mkdir(parents=True)
    existing.write_bytes(b"new")
    root = migrate(tmp_path)
    assert PathsConfig(state_dir=".local/state").state_dir == root / "state"
    assert VoiceConfig(model_path=".local/models/vosk").model_path == root / "models/vosk"
    assert existing.read_bytes() == b"new"
    assert (old / "state/item").read_bytes() == b"old"
    assert (root / "models/item").read_bytes() == b"old"
    (root / "logs/item").unlink()
    migrate(tmp_path)
    assert not (root / "logs/item").exists()
