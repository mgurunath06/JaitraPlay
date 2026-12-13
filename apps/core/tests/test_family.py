import time
from datetime import datetime
from pathlib import Path
from uuid import uuid4

import numpy as np
import pytest
from fastapi.testclient import TestClient
from jaitra_core import family
from jaitra_core.album import match
from jaitra_core.api.app import create_app
from jaitra_core.family import Command, Session
from jaitra_core.identity import ArcProfile, PeopleStore, PersonMetadata, View
from jaitra_core.runtime import CoreRuntime
from PIL import Image


def face(index):
    return View(
        id=uuid4().hex,
        vector=np.eye(1, 512, index)[0].tolist(),
        photo=str(index),
        key=(1, 0, "neutral", 1, "photo"),
        quality=100,
        created=100.0,
        session="import",
        trusted=True,
    )


@pytest.fixture
def core(config, repository_root):
    return CoreRuntime(config, repository_root=repository_root)


@pytest.mark.parametrize("relation", ["father", "other"])
def test_metadata_upgrade_without_reembedding(tmp_path, relation):
    store = PeopleStore(tmp_path)
    p = ArcProfile(id="a", name="A", relationship=relation, embeddings=[face(0).vector] * 5)
    store.save(p)
    data = PeopleStore(tmp_path).read()[0]
    assert data == p and data.nickname is None
    store.save(
        data.model_copy(
            update={"nickname": "Granny", "relationship": "grandmother", "side": "father"}
        )
    )
    new = PeopleStore(tmp_path).read()[0]
    assert new.id == p.id and new.embeddings == p.embeddings
    assert (new.relationship, new.side, new.nickname) == ("grandmother", "father", "Granny")


def test_layout_selection_exclusivity_and_anchors(core, tmp_path):
    folder = tmp_path / "People" / "Arun (Father)"
    folder.mkdir(parents=True)
    photo = folder / "group.jpg"
    photo.write_bytes(b"original")
    scan = Session(Command(action="preview", mode="layout", paths=[folder.parent]))
    a, b = face(0), face(1)
    scan.add([a, b], 0.45)
    scan.done = 1
    g = scan.status(core)["groups"][0]
    assert g["label"] == ("Arun", "father") and not core.people.read()
    dad = PersonMetadata(id="dad", name="Arun", relationship="father")
    with pytest.raises(ValueError, match="one face"):
        scan.review(core, Command(action="save", ids=[g["key"], a.id, b.id], person=dad))
    scan.review(core, Command(action="save", ids=[g["key"], a.id], person=dad))
    assert core.people.read()[0].imported == [a]
    assert photo.read_bytes() == b"original"
    with pytest.raises(ValueError, match="Too similar"):
        family.confirm(core, PersonMetadata(id="b", name="B", relationship="friend"), [a])
    child = ArcProfile(
        id="jaitra", name="Jaitra", relationship="other", embeddings=[face(2).vector] * 6
    )
    core.people.save(child)
    family.confirm(core, PersonMetadata(id="jaitra", name="Jaitra", relationship="other"), [b])
    updated = core.people.read()[1]
    assert updated.embeddings == child.embeddings and not updated.album
    assert match(updated, b.vector, None, core.config.face) == pytest.approx((0.97, 0))
    assert not core.learner.tracks


def test_clusters_review_and_suggestions(core, tmp_path):
    for i in range(3):
        (tmp_path / f"{i}.png").touch()
    scan = Session(Command(action="preview", paths=[tmp_path]))
    a, b, c = face(0), face(1), face(0)
    for v in (a, b, c):
        scan.add([v], 0.45)
        scan.done += 1
    family.confirm(core, PersonMetadata(id="jaitra", name="Jaitra", relationship="other"), [a])
    first, second = scan.status(core)["groups"]
    assert len(first["faces"]) == 2 and first["suggestion"] == "jaitra"
    assert not second["suggestion"]
    scan.review(core, Command(action="split", ids=[a.id, c.id]))
    assert len(scan.groups) == 3
    other = next(k for k, g in scan.groups.items() if g == [c])
    scan.review(core, Command(action="merge", ids=[other], target=a.id))
    assert scan.groups[a.id] == [a, c]
    scan.review(core, Command(action="skip", ids=[b.id]))
    assert b.id not in scan.groups and len(core.people.read()) == 1


def test_pause_resume_cancel_finish(core, tmp_path, monkeypatch):
    seen = []
    for i in range(3):
        (tmp_path / f"{i}.webp").write_bytes(b"original")

    class Fake:
        def __init__(self, root):
            pass

        def read(self, path):
            seen.append(path)
            return [face(0)], []

    monkeypatch.setattr(family, "Detector", Fake)
    monkeypatch.setattr(core.faces, "embed", lambda crops: ([face(0).vector], "fake"))
    scan = Session(Command(action="preview", paths=[tmp_path]))
    scan.done = 1
    scan.running = True
    scan.run(core)
    assert seen == scan.paths[1:] and scan.done == 3
    client = TestClient(create_app(core, manage_lifecycle=False))

    def send(action, **kwargs):
        return client.post("/api/v1/identity/family", json=dict(action=action, **kwargs)).json()

    for action in ["cancel", "finish"]:
        token = send("preview", paths=[str(tmp_path)])["token"]
        send("start", token=token)
        send("pause", token=token)
        for _ in range(100):
            if not send("status", token=token)["running"]:
                break
            time.sleep(0.01)
        send("start", token=token)
        for _ in range(100):
            result = send("status", token=token)
            if not result["running"]:
                break
            time.sleep(0.01)
        assert len(result["groups"][0]["faces"]) == 3
        assert send(action, token=token) == {}
        assert "expired" in send("status", token=token)["error"]
        assert not core.people.read()
    assert all(p.read_bytes() == b"original" for p in scan.paths)
    with pytest.raises(ValueError):
        family.files([Path(tmp_path.anchor)], "old")


@pytest.mark.parametrize("ext", ["jpg", "png", "webp", "heic"])
def test_generated_image_exif_and_blur(tmp_path, ext):
    import pillow_heif

    pillow_heif.register_heif_opener()
    from types import SimpleNamespace as Point

    from jaitra_core.photos import Detector

    class Synthetic:
        def detect(self, image):
            return Point(
                detections=[
                    Point(
                        keypoints=[Point(x=x, y=0.4) for x in (0.3, 0.7, 0.5)],
                        bounding_box=Point(width=112),
                    )
                ]
            )

    detector = Detector.__new__(Detector)
    detector.mp = Point(ImageFormat=Point(SRGB=1), Image=Point)
    detector.detector = Synthetic()
    image = Image.fromarray(
        np.random.default_rng(12).integers(0, 255, (160, 160, 3), dtype=np.uint8)
    )
    exif = Image.Exif()
    exif[306] = "2020:04:01 12:00:00"
    path = tmp_path / f"face.{ext}"
    image.save(path, exif=exif)
    views, errors = detector.read(path)
    assert not errors and datetime.fromtimestamp(views[0].created).year == 2020
    Image.new("RGB", (160, 160), "gray").save(path)
    assert "blurry" in detector.read(path)[1][0]
    assert detector.preview


def test_near_relative_needs_independent_views(core):
    a = face(0)
    family.confirm(core, PersonMetadata(id="a", name="A", relationship="sister"), [a])
    b = PersonMetadata(id="b", name="B", relationship="sister")
    views = [face(i) for i in range(2, 5)]
    for i, v in enumerate(views, 2):
        v.vector[0] = 0.4
        v.vector[1] = 0.8
        v.vector[i] = np.sqrt(0.2)
    with pytest.raises(ValueError, match="Too similar"):
        family.confirm(core, b, [views[0]] * 3)
    family.confirm(core, b, views)
    assert len(core.people.read()) == 2


def test_merge_profiles_keeps_main_anchors_and_before_backup(core):
    child = ArcProfile(
        id="jaitra", name="Jaitra", relationship="other", embeddings=[face(1).vector] * 6
    )
    core.people.save(child)
    family.confirm(core, PersonMetadata(id="second", name="Jay", relationship="other"), [face(0)])
    with pytest.raises(ValueError, match="main player"):
        family.combine(core, "jaitra", "second")
    family.combine(core, "second", "jaitra")
    (merged,) = core.people.read()
    assert merged.id == "jaitra" and merged.embeddings == child.embeddings
    assert len(merged.imported) == 1
    before = core.backups.root / core.backups.dates()[0] / "identity" / "people"
    assert {f.stem for f in before.glob("*.json")} == {"jaitra", "second"}


def test_generated_cluster_boundary(tmp_path):
    for i in range(3):
        (tmp_path / f"{i}.jpg").touch()
    scan = Session(Command(action="preview", paths=[tmp_path]))
    for i, similarity in enumerate([1.0, 0.68, 0.91], 1):
        v = face(i)
        v.vector[0] = similarity
        v.vector[i] = np.sqrt(1 - similarity**2)
        scan.add([v], 0.45)
        scan.done += 1
    assert sorted(map(len, scan.groups.values())) == [1, 2]


@pytest.mark.parametrize(
    "key,nick,relation,side",
    [
        ("Aaji", None, "grandmother", "father"),
        ("Dadi", None, "grandmother", "father"),
        ("Ajoba", None, "grandfather", "father"),
        ("Nani", None, "grandmother", "mother"),
        ("Nana", None, "grandfather", "mother"),
        ("father_mother", "Nanamma", "grandmother", "father"),
        ("mother_father", "Thatha", "grandfather", "mother"),
        ("father_younger_brother", "Babai", "uncle", "father"),
        ("mother_brother_wife", "Atta", "aunt", "mother"),
        ("elder_sister", "Akka", "sister", None),
        ("paternal grandmother", None, "grandmother", "father"),
        ("maternal grandfather", None, "grandfather", "mother"),
        ("father", "Nanna", "father", None),
    ],
)
def test_relation_snapshot(tmp_path, key, nick, relation, side):
    store = PeopleStore(tmp_path)
    store.directory.mkdir(parents=True)
    path = store.directory / "a.json"
    p = ArcProfile(id="a", name="A", relationship="other", embeddings=[face(0).vector] * 5)
    raw = p.model_copy(update={"relationship": key, "nickname": nick}).model_dump_json(
        exclude={"main_player"}
    )
    path.write_text(raw)
    store.migrate_relations()
    assert next(store.backups.root.rglob("a.json")).read_text() == raw
    saved = PeopleStore(tmp_path).read()[0]
    assert saved.id == p.id and saved.embeddings == p.embeddings
    assert (saved.relationship, saved.side, saved.nickname) == (relation, side, None)


def test_english_relations_only():
    import json

    from jaitra_core.identity import RELATIONS

    assert [row[0] for row in RELATIONS.values()] == [
        "Mother", "Father", "Sister", "Brother", "Grandmother", "Grandfather", "Aunt", "Uncle",
        "Cousin", "Friend", "Teacher", "Helper / Nanny", "Driver", "Other",
    ]  # fmt: skip
    assert all(len(row) == 1 for row in RELATIONS.values())
    assert "nanna" not in json.dumps(RELATIONS).casefold()


def test_custom_relation_names():
    person = PersonMetadata(id="a", name="A", relationship="father's younger brother")
    assert (person.relationship, person.side, person.nickname) == ("uncle", "father", None)
    side = PersonMetadata(id="a", name="A", relationship="Grandmother (Mother's side)")
    assert (side.relationship, side.side) == ("grandmother", "mother")
    custom = PersonMetadata(id="a", name="A", relationship="grandmother", nickname="Ammu")
    assert custom.nickname == "Ammu"
    assert PersonMetadata(id="a", name="A", relationship="friend", side="father").side is None
    typed = PersonMetadata(id="a", name="A", relationship="Neighbour")
    assert (typed.relationship, typed.side) == ("Neighbour", None)
