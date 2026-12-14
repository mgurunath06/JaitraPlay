import base64
import io
import json
from unittest.mock import Mock

import numpy as np
import onnxruntime as ort
import pytest
from fastapi.testclient import TestClient
from jaitra_core import faces
from jaitra_core.api.app import create_app
from jaitra_core.config.models import FaceConfig
from jaitra_core.identity import IdentityProfile, PersonProfile
from jaitra_core.runtime import CoreRuntime
from PIL import Image


def crop(size=112, fmt="JPEG"):
    buf = io.BytesIO()
    Image.new("RGB", (size, size), "red").save(buf, fmt)
    return base64.b64encode(buf.getvalue()).decode()


@pytest.mark.parametrize("bad", ["!!!!", "YWJj", crop(113), crop(fmt="PNG")])
def test_bad_crop(bad):
    with pytest.raises(ValueError):
        faces.decode(bad)


def test_decisions():
    cfg = FaceConfig()
    assert faces.decide([], cfg)["name"] is None
    assert faces.decide([(0.3, "a")], cfg)["decision"] == "reject"
    assert faces.decide([(0.4, "a")], cfg)["decision"] == "uncertain"
    assert faces.decide([(0.45, "a")], cfg)["name"] == "a"
    assert faces.decide([(0.6, "a"), (0.65, "b")], cfg)["name"] is None
    assert faces.decide([(0.5, "a"), (0.65, "b")], cfg)["name"] == "b"


def test_emotion_persists_daily_counts_only(config, repository_root, request):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.start()
    request.addfinalizer(runtime.stop)
    client = TestClient(create_app(runtime, manage_lifecycle=False))
    url = "/api/v1/tuning"
    for _ in range(2):
        assert client.post(url, json={"emotion": "happy"}).is_success
    for private_field in ("image", "scores", "confidence", "track", "personId", "time"):
        response = client.post(url, json={"emotion": "happy", private_field: "private"})
        assert response.status_code == 422
    with runtime.database.transaction() as conn:
        entries = [json.loads(row[0]) for row in conn.execute("SELECT payload FROM tuning")]
    assert len(entries) == 1
    assert entries[0] == {"emotion": "happy", "day": entries[0]["day"], "count": 2}


@pytest.mark.parametrize("active", faces.PROVIDERS)
def test_provider_order(monkeypatch, tmp_path, active):
    monkeypatch.setattr(faces, "verify", lambda path: None)
    monkeypatch.setattr(ort, "get_available_providers", lambda: faces.PROVIDERS)
    monkeypatch.setattr(ort, "preload_dlls", Mock())
    attempts = []

    def create(path, opts, providers):
        attempts.extend(providers)
        if providers[0] != active:
            raise RuntimeError
        session = Mock()
        session.get_providers.return_value = providers
        session.get_inputs.return_value = [Mock()]
        session.run.return_value = [np.ones((2, 512))]
        return session

    monkeypatch.setattr(ort, "InferenceSession", create)
    engine = faces.FaceEngine(tmp_path)
    engine.start()
    try:
        vectors, provider = engine.embed([crop(), crop()])
        assert provider == active and len(vectors) == 2
        assert attempts == list(faces.PROVIDERS[: faces.PROVIDERS.index(active) + 1])
        assert engine.session.run.call_count == 2
        assert (engine.timer is None) == (active == faces.CPU)
        if engine.timer:
            assert engine.timer.interval == 600
            engine.timer.cancel()
            engine.deadline = 0
            with monkeypatch.context() as patch:
                patch.setattr(faces.threading, "current_thread", lambda: engine.timer)
                engine._expire()
            assert engine.session is None
            assert engine.embed([crop(), crop()])[1] == active
    finally:
        engine.close()


def test_migrate_and_match(config, repository_root):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.people.save(
        PersonProfile(id="dad", name="Dad", relationship="father", descriptors=[[0.1] * 128])
    )
    session = Mock()
    session.get_providers.return_value = [faces.CPU]
    session.get_inputs.return_value = [Mock()]
    session.run.side_effect = lambda _, feed: [np.ones((len(next(iter(feed.values()))), 512))]
    runtime.faces = faces.FaceEngine(repository_root)
    runtime.faces.session = session
    client = TestClient(create_app(runtime, manage_lifecycle=False))
    embed = "/api/v1/identity/embed"
    enroll = "/api/v1/identity/people/dad/enroll"
    image = crop()
    for batch in ([], [image] * 11, ["a" * 87381], ["!!!!"]):
        assert client.post(embed, json={"crops": batch}).status_code == 422
    assert client.post(enroll, json={"crops": [image] * 4}).status_code == 422
    result = client.post(embed, json={"crops": [image]}).json()
    assert result["needsReenrollment"] == ["dad"]
    assert result["results"][0]["name"] is None
    assert client.post(enroll, json={"crops": [image] * 5}).json()["count"] == 5
    result = client.post(embed, json={"crops": [image] * 2}).json()
    assert not result["needsReenrollment"]
    assert [r["name"] for r in result["results"]] == ["Dad", "Dad"]
    files = [p for p in config.paths.state_dir.rglob("*") if p.is_file()]
    assert files == [runtime.people.directory / "dad.json"]
    data = json.loads(files[0].read_text())
    assert data.pop("nickname", None) is None
    assert set(data) == {"id", "name", "relationship", "model", "version", "embeddings", "crops"}
    assert len(data["embeddings"]) == 5 and data["crops"] == [image] * 5


def test_child_reenrollment(config, repository_root, monkeypatch):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.identity.save(IdentityProfile(descriptors=[[0.1] * 128] * 6))
    monkeypatch.setattr(
        runtime.faces, "embed", lambda crops: ([[1.0] + [0.0] * 511] * len(crops), faces.CPU)
    )
    client = TestClient(create_app(runtime, manage_lifecycle=False))
    url = "/api/v1/identity/embed"
    request = {"crops": [crop()] * 5}
    assert client.post(url, json=request).json()["needsReenrollment"] == ["jaitra"]
    assert client.post("/api/v1/identity/people/jaitra/enroll", json=request).status_code == 200
    response = client.post(url, json=request).json()
    assert response["needsReenrollment"] == []
    assert response["results"][0]["name"] == "Jaitra"


def test_live_verification_and_family_updates(config, repository_root, monkeypatch, request):
    runtime = CoreRuntime(config, repository_root=repository_root)
    client = TestClient(create_app(runtime, manage_lifecycle=False))
    runtime.start()
    request.addfinalizer(runtime.stop)
    monkeypatch.setattr(runtime.idle, "touch", lambda: None)
    people = "/api/v1/identity/people"
    embed = "/api/v1/identity/embed"
    # Six unit vectors with pairwise similarity .42, plus a new live view.
    vectors = np.zeros((7, 512))
    vectors[:, 0] = np.sqrt(0.42)
    vectors[:, 1:8] = np.eye(7) * np.sqrt(0.58)
    monkeypatch.setattr(
        runtime.faces, "embed", lambda crops: (vectors[-len(crops) :].tolist(), faces.CPU)
    )
    batch = {"name": "Mum", "relationship": "mother", "crops": [crop()] * 6}
    probe = {"crops": [crop()]}
    assert client.post(people + "/mum/enroll", json=batch).is_success
    vectors[:] = np.roll(vectors, -1, axis=0)
    assert client.post(embed, json=probe).json()["results"][0]["name"] is None
    result = client.post(embed, json={**probe, "verify": "mum"}).json()["results"][0]
    assert result["decision"] == "accept" and result["personId"] == "mum"
    assert runtime.people.read()[0].threshold == pytest.approx(0.38)
    with runtime.database.transaction() as conn:
        record = json.loads(conn.execute("SELECT payload FROM tuning").fetchone()[0])
    assert record == pytest.approx({"similarity": 0.42, "held_out": 0.42, "threshold": 0.38})
    metadata = {"name": "Mama", "id": "mum", "relationship": "mother"}
    assert client.patch(people, json=metadata).is_success
    assert client.post(embed, json=probe).json()["results"][0]["name"] == "Mama"
    views = {"crops": batch["crops"], "append": True}
    assert client.post(people + "/mum/enroll", json=views).json()["count"] == 10
    duplicate = client.post(people + "/dad/enroll", json={**batch, "name": "Dad"})
    assert duplicate.status_code == 409
    assert client.post(embed, json=probe).json()["results"][0]["name"] == "Mama"
    assert client.delete(people + "/mum").is_success
    assert client.post(people + "/dad/enroll", json={**batch, "name": "Dad"}).is_success
    assert client.post(embed, json=probe).json()["results"][0]["name"] == "Dad"
