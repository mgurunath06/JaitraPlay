import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jaitra_core.api.app import create_app
from jaitra_core.backups import Backups
from jaitra_core.identity import ArcProfile, PeopleStore, PersonProfile
from jaitra_core.runtime import CoreRuntime


def child():
    return ArcProfile(
        id="jaitra", name="Jaitra", relationship="other", embeddings=[[1.0] + [0.0] * 511] * 6
    )


def test_rotation(tmp_path):
    b = Backups(tmp_path / "state")
    for month in range(1, 4):
        for day in range(1, 20):
            path = b.root / f"2020-{month:02}-{day:02}_1200"
            path.mkdir(parents=True)
            (path / "manifest.json").write_text("{}")
    b.rotate()
    assert len(b.dates()) == 16
    assert b.dates()[-2:] == ["2020-02-19_1200", "2020-01-19_1200"]
    assert (b.root / "archive" / "2020-01-01_1200").exists()


def test_unreadable_backup_is_skipped(tmp_path, monkeypatch, caplog):
    b = Backups(tmp_path / "state")
    for name in ("2020-01-01_1200", "2020-01-02_1200"):
        (b.root / name).mkdir(parents=True)
        (b.root / name / "manifest.json").write_text("{}")
    blocked = b.root / "2020-01-02_1200" / "manifest.json"
    real_is_file = Path.is_file

    def is_file(self: Path) -> bool:
        if self == blocked:
            raise PermissionError(5, "Access is denied")
        return real_is_file(self)

    monkeypatch.setattr(Path, "is_file", is_file)
    assert b.dates() == ["2020-01-01_1200"]
    assert "Skipping unreadable backup 2020-01-02_1200" in caplog.text
    assert b.snapshot().exists()


def test_live_restore_and_wal(config, repository_root, tmp_path):
    assert Path(os.environ["LOCALAPPDATA"]).is_relative_to(tmp_path)
    r = CoreRuntime(config, repository_root=repository_root)
    with TestClient(create_app(r)) as client:
        r.people.save(child())
        path = r.people.directory / "jaitra.json"
        original = path.read_bytes()
        r.database.earn_sticker("first")
        folder = r.backups.snapshot()
        r.database.earn_sticker("second")
        with closing(sqlite3.connect(folder / "jaitra.db")) as db:
            assert db.execute("pragma integrity_check").fetchone() == ("ok",)
            assert db.execute("select activity_id from stickers").fetchall() == [("first",)]
        r.people.delete("jaitra")
        url = "/api/v1/identity/backups"
        assert folder.name in client.get(url).json()
        assert client.post(f"{url}/{folder.name}/restore").is_success
        assert path.read_bytes() == original
        assert r.people.read() == [child()]
        assert client.get("/api/v1/identity/people").json()[0]["main_player"]
        assert len(r.database.stickers()) == 1
        (folder / "identity/people/jaitra.json").write_text("{}")
        assert client.post(f"{url}/{folder.name}/restore").status_code == 409
        assert path.read_bytes() == original


@pytest.mark.parametrize("change", [None, {"version": 88}, {"model": "unknown"}])
def test_protected(tmp_path, change, caplog):
    store = PeopleStore(tmp_path / "state")
    store.save(child())
    other = child().model_copy(update={"id": "other"})
    path = store.directory / "other.json"
    content = json.dumps({**other.model_dump(exclude={"main_player"}), **change}) if change else "{"
    path.write_text(content)
    assert store.read() == [child()]
    assert "other.json" in caplog.text
    with pytest.raises(ValueError):
        store.save(other)
    with pytest.raises(ValueError):
        store.delete("other")
    assert path.read_text() == content


def test_atomic_failure(tmp_path, monkeypatch):
    store = PeopleStore(tmp_path / "state")
    store.save(child())

    def fail(fd):
        raise OSError("disk full")

    monkeypatch.setattr(os, "fsync", fail)
    with pytest.raises(OSError):
        store.save(child().model_copy(update={"name": "changed"}))
    assert store.read() == [child()]
    assert list(store.directory.iterdir()) == [store.directory / "jaitra.json"]


def test_migrate_crops(tmp_path):
    store = PeopleStore(tmp_path / "state")
    store.save(child())
    legacy = PersonProfile(
        id="dad", name="Dad", relationship="father", descriptors=[[0.1] * 128], crops=["crop"] * 6
    )
    store.save(legacy)
    path = store.directory / "jaitra.json"
    before = path.read_bytes()

    def embed(images):
        assert images == legacy.crops
        return child().embeddings, "CPU"

    store.migrate(embed)
    dad, jaitra = store.read()
    assert isinstance(dad, ArcProfile) and dad.crops == legacy.crops
    assert jaitra == child() and path.read_bytes() == before
    saved = store.backups.root / store.backups.dates()[0] / "identity/people/dad.json"
    assert PersonProfile.model_validate_json(saved.read_bytes()) == legacy


def test_refresh_keeps_six_anchors(config, repository_root, monkeypatch):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.people.save(child())
    fresh = [[0.0, 1.0] + [0.0] * 510] * 6
    monkeypatch.setattr(runtime.faces, "embed", lambda crops: (fresh, "CPU"))
    with TestClient(create_app(runtime, manage_lifecycle=False)) as client:
        for crop in ("AAAA", "BBBB"):
            url = "/api/v1/identity/people"
            assert client.post(url + "/jaitra/enroll", json={"crops": [crop] * 6}).is_success
            profile = runtime.people.read()[0]
            assert profile.embeddings == child().embeddings + fresh
            assert profile.crops == [crop] * 6
            assert "crops" not in client.get(url).json()[0]


def test_model_switch_keeps_trusted_photos_and_old_vectors(tmp_path, monkeypatch):
    from jaitra_core.identity import Album, View

    store = PeopleStore(tmp_path / "state")
    p = child()
    p.crops = ["anchor"] * 6
    view = View(
        id="view",
        vector=p.embeddings[0],
        photo="trusted",
        trusted=True,
        key=(1, 1, "smile", 1, "near"),
        quality=1,
        created=1,
        session="one",
    )
    p.album = Album(enabled=True, views=[view])
    store.save(p)
    monkeypatch.setattr("jaitra_core.identity.CURRENT_MODEL", "next")
    fresh = [0.0, 1.0] + [0.0] * 510
    store.migrate(lambda crops: ([fresh] * len(crops), "CPU"))
    updated = store.read()[0]
    assert updated.model == "next"
    assert updated.embeddings == [fresh] * 6
    assert updated.album.views[0].vector == fresh
    assert updated.album.views[0].photo == "trusted"
    saved = store.backups.root / store.backups.dates()[0] / "identity/people/jaitra.json"
    assert ArcProfile.model_validate_json(saved.read_bytes()) == p
