import base64
import io
import time

import numpy as np
from fastapi.testclient import TestClient
from jaitra_core.album import Observation, album, control, insert, limit, match, quality, review
from jaitra_core.api.app import create_app
from jaitra_core.config.models import FaceConfig
from jaitra_core.identity import Album, ArcProfile, View
from jaitra_core.runtime import CoreRuntime
from PIL import Image

cfg = FaceConfig()


def vector(score=1.0, axis=1):
    v = np.zeros(512)
    v[0] = score
    v[axis] = (1 - score**2) ** 0.5
    return v.tolist()


def person(key="jaitra"):
    return ArcProfile(id=key, name=key, relationship="other", embeddings=[vector()] * 5)


def obs(**kwargs):
    return Observation(
        **(
            dict(
                track="a",
                time=0,
                size=90,
                clear=True,
                yaw=0,
                pitch=0,
                expression="smile",
                distance="desk",
            )
            | kwargs
        )
    )


def view(i=1, score=0.7, **kwargs):
    return View(
        **(
            dict(
                id=str(i),
                vector=vector(score, i),
                quality=i,
                created=time.time(),
                session="first",
                key=(0, 0, "smile", 1, "desk"),
            )
            | kwargs
        )
    )


def picture(blur=False):
    buf = io.BytesIO()
    image = (
        Image.new("L", (112, 112), 125)
        if blur
        else Image.fromarray(np.random.default_rng(2).integers(50, 210, (112, 112), dtype=np.uint8))
    )
    image.save(buf, "JPEG")
    return base64.b64encode(buf.getvalue()).decode()


def test_quality():
    assert quality(picture(), obs())
    assert not quality(picture(True), obs())
    for bad in [obs(size=63), obs(clear=False), obs(yaw=89), obs(pitch=50)]:
        assert not quality(picture(), bad)


def test_capacity_diversity_and_confirmation():
    a = Album(enabled=True)
    for i in range(1, 7):
        assert insert(a, view(i), 0.45)
    assert not insert(a, view(7, 0.8), 0.45)
    assert not insert(a, view(7, 0.5, quality=0.2), 0.45)
    assert insert(a, view(7, 0.5), 0.45)
    assert len(a.views) == 6 and a.views[0].id == "2"
    assert not insert(a, view(7, 0.5), 0.45)
    assert not any(v.trusted for v in a.views)
    assert insert(a, view(7, 0.5, session="second"), 0.45)
    assert a.views[-1].trusted
    assert insert(a, view(2, created=time.time() + 601), 0.45)
    assert a.views[0].trusted


def test_review_controls_and_matching():
    p = person()
    assert album(person("someone")).enabled
    a = album(p)
    p.album = a
    a.views = [
        view(photo="abc"),
        view(2, 0.0),
        view(3, key=(2, 0, "open", 1, "desk"), trusted=True),
    ]
    v = vector(0.4)
    assert match(p, v, obs(), cfg)[0] < cfg.accept
    a.views[0].trusted = True
    review(p, a, [p], cfg)
    assert len(a.views) == 3 and not a.views[1].trusted and limit(p, cfg) > cfg.accept
    assert match(p, v, obs(), cfg)[0] > limit(p, cfg)
    assert match(p, v, obs(yaw=60, expression="open"), cfg)[0] < cfg.accept
    control(a, "photos")
    assert not a.views[0].photo and match(p, v, obs(), cfg)[0] > 0.5
    control(a, "remove-1")
    assert len(a.views) == 2 and not any(v.trusted for v in a.views)
    a.views.append(view(4, created=time.time() - 86400))
    control(a, "undo")
    assert [s.id for s in a.views] == ["4"]
    control(a, "reset")
    assert not a.views and p.embeddings == [vector()] * 5


def test_crossing_replay_and_rate(config, repository_root):
    runtime = CoreRuntime(config, repository_root=repository_root)
    p = person()
    runtime.people.save(p)
    learner = runtime.learner
    crop = picture()
    # Strong first child, second enters, overlapping detections break both chains.
    for t, key, score, rival in [
        (0, "a", 0.8, 0),
        (350, "a", 0.8, 0),
        (700, "a", 0.8, 0),
        (700, "b", 0.4, 0.8),
        (1050, "cross", 0.4, 0.6),
        (1400, "a2", 0.41, 0),
        (1750, "b2", 0.8, 0.9),
    ]:
        learner.observe(p, obs(time=t, track=key), vector(score), crop, score, rival)
    assert not album(learner.profiles()[0]).views
    # A ready track must not lend confidence to a weak, disputed or occluded view.
    for start, score, rival, clear in [
        (2000, cfg.accept, 0, True),
        (4000, 0.8, 0.79, True),
        (6000, 0.8, 0, False),
    ]:
        for t in range(start, start + 1400, 350):
            learner.observe(p, obs(time=t), vector(0.8), crop, 0.8, 0)
        learner.observe(p, obs(time=start + 1400, clear=clear), vector(score), crop, score, rival)
        assert not album(learner.profiles()[0]).views
        assert "a" not in learner.tracks
    for t in range(8000, 9500, 350):
        learner.observe(p, obs(time=t), vector(0.8), crop, 0.8, 0)
    saved = learner.profiles()[0]
    assert len(saved.album.views) == 1
    learner.observe(saved, obs(time=9800, yaw=60), vector(), crop, 1, 0)
    assert len(learner.profiles()[0].album.views) == 1
    client = TestClient(create_app(runtime, manage_lifecycle=False))
    url = "/api/v1/identity/people"
    assert "album" not in client.get(url).json()[0]
    path = url + "/jaitra/album/"
    assert client.post(path + "get").json()["views"][0]["photo"] == crop
    assert client.post(path + "pause").json()["paused"]
    assert not client.post(path + "toggle").json()["enabled"]
    assert not client.post(path + "photos").json()["views"][0].get("photo")
    assert not client.post(path + "reset").json()["views"]
    assert learner.profiles()[0].embeddings == p.embeddings


def test_synthetic_rates():
    p = person()
    a = album(p)
    expressions = ["neutral", "smile", "open", "squint", "frown", "puff"]
    probes = []
    for y in range(-2, 3):
        for e in expressions:
            i = len(probes) + 1
            o = obs(yaw=y * 30, expression=e)
            probes.append((i, o))
            s = view(i, 0.55, key=(*o.pose(), 1, "desk"))
            insert(a, s, cfg.accept)
            insert(a, s.model_copy(update={"session": "again"}), cfg.accept)
    review(p, a, [p], cfg)
    learned = p.model_copy(update={"album": a})
    for profile, expected in [(p, 1), (learned, 2)]:
        for i, o in probes:
            positives = [vector(0.65, i), vector(0.4, i)]
            negatives = [vector(0.2, i), vector(0.39, i + 100)]
            assert (
                sum(match(profile, v, o, cfg)[0] >= limit(profile, cfg) for v in positives)
                == expected
            )
            assert not any(match(profile, v, o, cfg)[0] >= limit(profile, cfg) for v in negatives)


def test_api_quarantine_and_idle(config, repository_root, monkeypatch):
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.start()
    try:
        runtime.people.save(person())
        client = TestClient(create_app(runtime, manage_lifecycle=False))
        base = "/api/v1/identity/"
        assert client.get(base + "learning").json()
        crop = picture()
        monkeypatch.setattr(runtime.faces, "embed", lambda crops: ([vector(0.8)], "CPU"))
        for session in ["first", "second"]:
            runtime.learner.session = session
            runtime.learner.last = 0
            for t in range(0, 1601, 400):
                response = client.post(
                    base + "embed",
                    json={"observation": obs(time=t, track=session).model_dump(), "crops": [crop]},
                )
                assert response.json()["results"][0]["personId"] == "jaitra"
            p = runtime.learner.profiles()[0]
            assert p.album.views[0].trusted == (session == "second")
        runtime.learner.idle()
        assert runtime.learner.profiles()[0].album.limit > cfg.accept
        with runtime.database.transaction() as conn:
            assert conn.execute("SELECT count(*) FROM tuning").fetchone()[0] >= 1
        client.post(base + "people/jaitra/album/pause")
        assert not client.get(base + "learning").json()
    finally:
        runtime.stop()
