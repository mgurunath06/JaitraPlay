from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jaitra_core.api.app import create_app
from jaitra_core.config import AppConfig
from jaitra_core.persistence import Database
from jaitra_core.runtime import CoreRuntime
from jaitra_core.tuning import Event, propose, save, summary
from pydantic import ValidationError


def test_child_samples(tmp_path: Path, repository_root: Path) -> None:
    db = Database(tmp_path / "db", repository_root / "migrations")
    db.open()
    db.migrate("test")
    for i in range(20):
        save(
            db,
            Event(
                game="road",
                gesture="thumb",
                handPx=34 + i,
                hold=90 + i * 6,
                outcome="miss" if i < 5 else "action",
            ),
        )
    assert summary(db)["proposals"] == {"road.thumb.response": 0.39, "road.thumb.confidence": 0.38}
    with db.transaction() as conn:
        conn.execute("UPDATE tuning SET recorded=unixepoch()-604801")
    assert summary(db)["events"] == []
    db.close()


def test_noise_and_privacy() -> None:
    assert propose([dict(game="road", gesture="palm", count=20, false=6, miss=7)]) == {
        "road.palm.confidence": 0.47
    }
    assert propose([]) == {}
    with pytest.raises(ValidationError):
        Event.model_validate(dict(game="road", gesture="thumb", outcome="action", crop="bad"))


def test_check_and_clear(config: AppConfig, repository_root: Path) -> None:
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.start()
    try:
        with TestClient(create_app(runtime, manage_lifecycle=False)) as client:
            url = "/api/v1/tuning"
            report = dict(
                camera=29,
                face=21,
                hands=20,
                landmarker=19,
                faceDevice="GPU",
                handsDevice="CPU",
                landmarkerDevice="GPU",
                p50=50,
                p95=100,
                matched=5,
                status="pass",
            )
            assert client.post(url, json=report).is_success
            assert client.post(url, json={**report, "frame": "bad"}).status_code == 422
            assert client.post(
                url, json=dict(game="express", gesture="point", outcome="false")
            ).is_success
            saved = client.get(url).json()
            assert saved["check"] == report
            assert saved["events"][0]["false"] == 1
            assert client.delete(url).is_success
            assert client.get(url).json() == {"check": None, "events": [], "proposals": {}}
    finally:
        runtime.stop()
