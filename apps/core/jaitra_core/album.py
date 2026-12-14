"""Anchor-bounded learning. Only camera observations can supply continuity evidence."""

import time
from datetime import date
from typing import Literal
from uuid import uuid4

import numpy as np
from pydantic import BaseModel, ConfigDict, Field

from jaitra_core import accuracy, tuning
from jaitra_core.config.models import FaceConfig
from jaitra_core.faces import decode
from jaitra_core.identity import CURRENT_MODEL, Album, ArcProfile, PeopleStore, View
from jaitra_core.persistence import Database


class Observation(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False, extra="forbid")
    track: str = Field(max_length=100, min_length=1)
    time: float
    size: float
    clear: bool
    yaw: float
    pitch: float
    expression: Literal["neutral", "smile", "open", "squint", "frown", "puff"]
    distance: Literal["desk", "room"]

    def pose(self) -> tuple[int, int, str]:
        return (
            max(-2, min(2, round(self.yaw / 30))),
            max(-1, min(1, round(self.pitch / 20))),
            self.expression,
        )


def album(p: ArcProfile) -> Album:
    return p.album or Album(enabled=True)


def limit(p: ArcProfile, cfg: FaceConfig) -> float:
    calibrated = album(p).limit
    if calibrated is not None:
        return calibrated
    return p.threshold if p.threshold is not None else cfg.accept


def held(vectors: list[list[float]]) -> float:
    matrix = np.asarray(vectors)
    scores = matrix @ matrix.T
    np.fill_diagonal(scores, -1)
    return float(np.quantile(scores.max(axis=1), 0.1))


def floor(p: ArcProfile, cfg: FaceConfig) -> float:
    # Reserve one margin below the weaker enrollment neighbours.
    return max(cfg.reject, min(p.threshold or cfg.accept, held(p.embeddings)) - cfg.margin)


def match(
    p: ArcProfile, v: list[float], obs: Observation | None, cfg: FaceConfig
) -> tuple[float, float]:
    anchor = float(np.clip(max(np.asarray(p.embeddings) @ v), -1, 1))
    # Owner-confirmed photos are recognition evidence, never continuity evidence.
    best = anchor
    if p.imported:
        now = time.time()
        best = max(
            float(np.dot(s.vector, v)) - min(0.03, max(0, now - s.created) / (365 * 86400) * 0.01)
            for s in p.imported
        )
        if not p.photo_seed:
            best = max(best, anchor)
    if not p.album or not p.album.views or anchor < floor(p, cfg):
        return min(1.0, best), anchor

    def distance(s: View) -> int:
        if not obs:
            return 0
        y, b, e = obs.pose()
        return abs(s.key[0] - y) + abs(s.key[1] - b) + 2 * (s.key[2] != e)

    trusted = [s for s in p.album.views if s.trusted]
    closest = min(map(distance, trusted), default=0)
    now = time.time()
    for s in trusted:
        if distance(s) == closest:
            age = max(0, now - s.created) / (365 * 86400)
            best = max(best, float(np.dot(s.vector, v)) - min(0.03, 0.01 * age))
    # Pending evidence cannot cross the acceptance threshold by itself.
    if best >= limit(p, cfg) and any(
        not s.trusted and distance(s) == 0 and np.dot(s.vector, v) > best for s in p.album.views
    ):
        best += 0.002
    return min(1.0, best), anchor


def quality(crop: str, obs: Observation) -> tuple[float, int] | None:
    if obs.size < 64 or not obs.clear or abs(obs.yaw) > 80 or abs(obs.pitch) > 45:
        return None
    gray = decode(crop)[18:96, 16:96].mean(axis=2)
    lap = 4 * gray[1:-1, 1:-1] - gray[2:, 1:-1] - gray[:-2, 1:-1] - gray[1:-1, 2:] - gray[1:-1, :-2]
    sharp = float(lap.var())
    light = float(gray.mean())
    if sharp < 65 or not 25 < light < 235:
        return None
    return min(obs.size, 200) * min(sharp, 1500), int(light > 85) + int(light > 170)


def insert(a: Album, new: View, threshold: float) -> bool:
    group = [s for s in a.views if s.key == new.key]
    # Independent repeat sightings may confirm even a full bin, without saving duplicates.
    changed = False
    for s in group:
        if (
            not s.trusted
            and (s.session != new.session or new.created - s.created >= 600)
            and np.dot(s.vector, new.vector) >= threshold
        ):
            s.trusted = True
            s.confirmed = new.created
            changed = True
    if group and max(np.dot(s.vector, new.vector) for s in group) > 0.985:
        return changed
    if len(group) >= 6 or len(a.views) >= 400:
        pool = group if len(group) >= 6 else a.views
        worst = min(pool, key=lambda s: s.quality)
        peers = [s for s in pool if s is not worst]

        def nearest(view: View) -> float:
            return max(float(np.dot(s.vector, view.vector)) for s in peers)

        if new.quality <= worst.quality or nearest(new) >= nearest(worst):
            return changed
        a.views.remove(worst)
    a.views.append(new)
    return True


def review(p: ArcProfile, a: Album, profiles: list[ArcProfile], cfg: FaceConfig) -> float:
    minimum = floor(p, cfg)
    anchors = np.asarray(p.embeddings)
    others = [
        np.asarray(
            q.embeddings + [s.vector for s in (q.imported or []) + album(q).views if s.trusted]
        )
        for q in profiles
        if q.id != p.id
    ]

    def safe(s: View) -> bool:
        score = float(max(anchors @ s.vector))
        return score >= minimum and all(score - max(m @ s.vector) >= cfg.margin for m in others)

    for s in a.views:
        if s.trusted and not safe(s):
            s.trusted = False
            s.confirmed = None
    trusted = [s for s in a.views if s.trusted]
    base = p.threshold if p.threshold is not None else cfg.accept
    if trusted:
        # Check new views against anchors and the previously trusted neighbours.
        # A new view cannot corroborate itself or another pending view.
        samples = np.asarray(p.embeddings + [s.vector for s in trusted])
        scores = samples @ samples.T
        np.fill_diagonal(scores, -1)
        # Reject isolated trusted outliers while retaining valid lower-scoring poses.
        nearest = scores[len(p.embeddings) :].max(axis=1)
        cutoff = max(minimum, min(base, float(np.median(nearest)) - cfg.margin))
        for s, score in zip(trusted, nearest, strict=True):
            if score < cutoff:
                s.trusted = False
                s.confirmed = None
    statistic = held(p.embeddings + [s.vector for s in a.views if s.trusted])
    a.limit = (
        min(base + 0.03, max(base, statistic - cfg.margin))
        if any(s.trusted for s in a.views)
        else None
    )
    return statistic


def today(timestamp: float) -> bool:
    return date.fromtimestamp(timestamp) == date.today()


def control(a: Album, action: str) -> None:
    if action == "toggle":
        a.enabled = not a.enabled
    elif action == "pause":
        now = date.today().isoformat()
        a.pause = "" if a.pause == now else now
    elif action == "reset":
        a.views = []
    elif action == "undo":
        a.views = [s for s in a.views if not today(s.created)]
        for s in a.views:
            if s.confirmed and today(s.confirmed):
                s.trusted = False
                s.confirmed = None
    elif action == "photos":
        for s in a.views:
            s.photo = None
    elif action.startswith("remove-"):
        bad = next((s for s in a.views if s.id == action[7:]), None)
        if bad:
            a.views = [s for s in a.views if s is not bad]
            for s in a.views:
                if abs(s.created - bad.created) <= 60 or np.dot(bad.vector, s.vector) > 0.85:
                    s.trusted = False
                    s.confirmed = None
                    s.session = bad.session


class Learner:
    def __init__(self, store: PeopleStore, cfg: FaceConfig, db: Database):
        self.store = store
        self.cfg = cfg
        self.db = db
        self.session = uuid4().hex
        self.tracks: dict[str, tuple[str, float, float, bool, float]] = {}
        self.last = 0.0

    def profiles(self) -> list[ArcProfile]:
        return [
            p for p in self.store.read() if isinstance(p, ArcProfile) and p.model == CURRENT_MODEL
        ]

    def save(
        self,
        p: ArcProfile,
        a: Album,
        profiles: list[ArcProfile],
        score: float,
        *,
        calibrate: bool = False,
    ) -> None:
        statistic = review(p, a, profiles, self.cfg)
        updated = p.model_copy(update={"album": a})
        if calibrate and a.limit is not None:
            suggested = accuracy.estimate(updated, profiles, self.cfg, a.limit)["suggested"]
            a.limit = max(a.limit, suggested)
        if a != p.album:
            self.store.save(updated)
        if a.limit is not None:
            tuning.save(
                self.db,
                tuning.FaceCheck(
                    similarity=score, held_out=statistic, threshold=limit(updated, self.cfg)
                ),
            )

    def idle(self) -> None:
        with self.store.lock:
            self.tracks.clear()
            self.session = uuid4().hex
            profiles = self.profiles()
            for p in profiles:
                if p.album and p.album.views:
                    self.save(
                        p, p.album.model_copy(deep=True), profiles, held(p.embeddings),
                        calibrate=True,
                    )

    def observe(
        self,
        p: ArcProfile,
        obs: Observation,
        v: list[float],
        crop: str,
        anchor: float,
        rival: float,
    ) -> None:
        with self.store.lock:
            now = time.time()
            self.tracks = {k: t for k, t in self.tracks.items() if now - t[4] < 2}
            previous = self.tracks.pop(obs.track, None)
            a = album(p)
            if (
                not a.enabled
                or a.pause == date.today().isoformat()
                or anchor < floor(p, self.cfg)
            ):
                return
            continuous = previous and previous[0] == p.id and 0 < obs.time - previous[2] <= 800
            clear_rival = anchor - rival >= self.cfg.margin
            strong = clear_rival and anchor >= limit(p, self.cfg) + self.cfg.margin
            ready = False
            since = obs.time
            if previous and continuous:
                since = previous[1]
                ready = previous[3] or (strong and obs.time - since >= 1000)
            if not strong and (not ready or anchor < limit(p, self.cfg) - self.cfg.margin):
                return
            self.tracks[obs.track] = (p.id, since, obs.time, ready, now)
            if (
                not ready
                or not previous
                or not previous[3]
                or now - self.last < 21
                or not obs.clear
            ):
                return
            metrics = quality(crop, obs)
            if not metrics:
                return
            profiles = self.profiles()
            if not any(current is p or current == p for current in profiles):
                return
            a = a.model_copy(deep=True)
            view = View(
                id=uuid4().hex,
                vector=v,
                photo=crop,
                key=(*obs.pose(), metrics[1], obs.distance),
                quality=metrics[0],
                created=now,
                session=self.session,
            )
            if insert(a, view, limit(p, self.cfg)):
                self.save(p, a, profiles, anchor)
                self.last = now
