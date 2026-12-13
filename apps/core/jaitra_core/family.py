"""One volatile, owner-reviewed import per running core."""

import re
import threading
import time
from pathlib import Path
from typing import Any, Literal
from uuid import uuid4

import numpy as np
import win32api
import win32file
import win32process
from PIL import Image
from pydantic import BaseModel, Field

from jaitra_core.album import album
from jaitra_core.config.models import FaceConfig
from jaitra_core.identity import ArcProfile, PersonMetadata, View
from jaitra_core.photos import Detector
from jaitra_core.runtime import CoreRuntime

# Four generated identities at three rotations each: cross-person cosine <= .68,
# within-person >= .91. Prefer extra groups the owner can merge over false joins.
CLUSTER_MIN = 0.70


class Command(BaseModel):
    action: Literal[
        "preview",
        "start",
        "pause",
        "status",
        "cancel",
        "finish",
        "split",
        "merge",
        "skip",
        "save",
        "combine",
    ]
    token: str = ""
    paths: list[Path] = Field(default_factory=list)
    mode: Literal["files", "layout", "old"] = "old"
    ids: list[str] = Field(default_factory=list)
    target: str = ""
    person: PersonMetadata | None = None


def files(paths: list[Path], mode: str) -> list[Path]:
    def local(p: Path) -> bool:
        return (
            p.is_absolute()
            and len(p.drive) == 2
            and ".." not in p.parts
            and win32file.GetDriveType(p.anchor) in (2, 3, 5)
            and p != p.parent
            and not any(q.is_symlink() or q.is_junction() for q in (p, *p.parents))
        )

    if not paths or not all(local(p) for p in paths):
        raise ValueError("Choose a local folder below the drive root.")
    if mode != "files":
        if len(paths) != 1 or not paths[0].is_dir():
            raise ValueError("Choose one folder.")
        root = paths[0]
        paths = []
        for folder, dirs, names in root.walk():
            dirs[:] = [d for d in dirs if local(folder / d)]
            paths.extend(folder / name for name in names)
    return list(
        dict.fromkeys(
            p
            for p in paths
            if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
            and p.is_file()
            and local(p)
        )
    )


def evidence(p: ArcProfile) -> list[list[float]]:
    return p.embeddings + [v.vector for v in (p.imported or []) + album(p).views if v.trusted]


def rank(vector: list[float], profiles: list[ArcProfile]) -> list[tuple[float, str]]:
    return sorted(
        ((float(max(np.asarray(evidence(p)) @ vector)), p.id) for p in profiles), reverse=True
    )


def check(
    vectors: list[list[float]], profiles: list[ArcProfile], pid: str, cfg: FaceConfig
) -> None:
    galleries = {p.id: np.asarray(evidence(p)) for p in profiles}
    for vector in vectors:
        scores = {key: float(max(matrix @ vector)) for key, matrix in galleries.items()}
        own = scores.pop(pid, None)
        rival = max(scores.values(), default=-1.0)
        if rival < cfg.accept - cfg.margin:
            continue
        if own is None and rival < CLUSTER_MIN:
            # Require two other distinct, corroborating views for a close new relative.
            peers = [v for v in vectors if cfg.accept <= np.dot(v, vector) < 0.985]
            if len(peers) >= 2 and any(np.dot(peers[0], p) < 0.985 for p in peers[1:]):
                own = float(np.median(np.asarray(peers) @ vector))
        if rival >= 0.985 or own is None or own - rival < cfg.margin:
            raise ValueError("Too similar to another person. Add clearer views from more angles.")


def diverse(views: list[View]) -> list[View]:
    kept: list[View] = []
    for view in sorted(views, key=lambda v: (v.quality, v.created), reverse=True):
        if all(np.dot(view.vector, k.vector) < 0.985 for k in kept):
            kept.append(view)
        if len(kept) == 20:
            break
    return kept


def confirm(runtime: CoreRuntime, person: PersonMetadata, views: list[View]) -> None:
    profiles = runtime.learner.profiles()
    old = next((p for p in profiles if p.id == person.id), None)
    for p in runtime.people.read():
        if p.id == person.id and not old:
            raise ValueError("Refresh this person on camera first.")
        if p.id != person.id and p.name.casefold() == person.name.casefold():
            raise ValueError("Pick the existing person or choose a different name.")
    if person.name.strip().casefold() in {"unknown", "jaitra"} and person.id != "jaitra":
        raise ValueError("Choose a different name.")
    check([v.vector for v in views], profiles, person.id, runtime.config.face)
    chosen = diverse(views + (old.imported or [] if old else []))
    if old and not old.photo_seed:
        updated = old.model_copy(update={"imported": chosen})
    else:
        seed = chosen[0]
        if old:
            person = PersonMetadata.model_validate(
                old.model_dump(include=set(PersonMetadata.model_fields))
            )
        updated = ArcProfile(
            **person.model_dump(),
            embeddings=[seed.vector],
            crops=[seed.photo or ""],
            imported=chosen,
            photo_seed=True,
            album=old.album if old else None,
        )
    runtime.people.save(updated)
    runtime.learner.tracks.clear()


def combine(runtime: CoreRuntime, source: str, target: str) -> None:
    profiles = {p.id: p for p in runtime.learner.profiles()}
    if source == "jaitra" or source == target or not {source, target} <= profiles.keys():
        raise ValueError("Keep Jaitra as the main player. Choose two current profiles.")
    a, b = profiles[source], profiles[target]
    anchors = [p for p in (b, a) if not p.photo_seed] or [b]
    vectors = [v for p in anchors for v in p.embeddings]
    crops = [s for p in anchors for s in p.crops or []]
    merged = album(b).model_copy(deep=True)
    merged.views.extend(v for v in album(a).views if v.trusted)
    if len(merged.views) > 400 or len(vectors) > 16:
        raise ValueError("Too many enrolled views to merge without losing anchors.")
    photos = diverse((b.imported or []) + (a.imported or []))
    if anchors[0].photo_seed:
        vectors = [photos[0].vector]
        crops = [photos[0].photo or ""]
    updated = b.model_copy(
        update=dict(
            embeddings=vectors,
            angles=sorted(set((a.angles or []) + (b.angles or []))) or None,
            crops=crops or None,
            photo_seed=anchors[0].photo_seed,
            album=merged,
            imported=photos or None,
        )
    )
    runtime.people.save(updated)
    runtime.people.delete(source, backup=False)
    runtime.learner.tracks.clear()


class Session:
    def __init__(self, request: Command):
        self.token = uuid4().hex
        self.paths = files(request.paths, request.mode)
        self.mode = request.mode
        self.done = 0
        self.running = False
        self.error = ""
        self.skips: list[str] = []
        self.previews: dict[int, str] = {}
        self.groups: dict[str, list[View]] = {}
        self.labels: dict[str, tuple[str, str]] = {}
        self.sources: dict[str, int] = {}
        self.centres: dict[str, np.ndarray[Any, Any]] = {}
        self.lock = threading.RLock()
        self.pause = False

    def add(self, views: list[View], threshold: float) -> None:
        path = self.paths[self.done]
        label = re.fullmatch(r"(.+?)\s*\(([^()]+)\)", path.parent.name)
        if self.mode == "layout" and not label:
            self.skips.append(f"{path.name} — use Name (relation)")
            return
        for v in views:
            self.sources[v.id] = self.done
            group = "files"
            if self.mode == "layout" and label:
                group = path.parent.name
                self.labels[group] = (label[1].strip(), label[2].strip().lower())
            elif self.mode == "old":
                # Online cosine clustering with a conservative minimum.
                score, group = max(
                    (
                        (float(np.dot(c, v.vector) / np.linalg.norm(c)), k)
                        for k, c in self.centres.items()
                        if self.sources[self.groups[k][-1].id] != self.done
                    ),
                    default=(-1.0, ""),
                )
                if score < max(CLUSTER_MIN, threshold):
                    group = v.id
                self.centres[group] = self.centres.get(group, np.zeros(512)) + v.vector
            self.groups.setdefault(group, []).append(v)

    def run(self, runtime: CoreRuntime) -> None:
        try:
            win32process.SetThreadPriority(win32api.GetCurrentThread(), -1)
            detector = Detector(runtime.repository_root)
            while not self.pause and self.done < len(self.paths):
                path = self.paths[self.done]
                try:
                    views, reasons = detector.read(path)
                except (OSError, ValueError, Image.DecompressionBombError):
                    views, reasons = [], ["unreadable"]
                for i in range(0, len(views), 10):
                    if self.pause:
                        return
                    if runtime.health.ready:
                        runtime.idle.touch()
                    batch = views[i : i + 10]
                    vectors, _ = runtime.faces.embed([v.photo or "" for v in batch])
                    for v, vector in zip(batch, vectors, strict=True):
                        v.vector = vector
                with self.lock:
                    if self.pause:
                        return
                    if reasons and detector.preview and len(self.previews) < 100:
                        self.previews[len(self.skips)] = detector.preview
                    self.skips.extend(f"{path.name} — {reason}" for reason in reasons)
                    self.add(views, runtime.config.face.accept)
                    self.done += 1
                time.sleep(0.01)
        except Exception:
            self.error = "Scan stopped. Check the face engine and resume."
        finally:
            self.running = False

    def review(self, runtime: CoreRuntime, cmd: Command) -> None:
        if self.done != len(self.paths) or self.running:
            raise ValueError("Finish scanning first.")
        key = cmd.ids[0]
        group = self.groups[key]
        if cmd.action == "merge":
            if key == cmd.target:
                raise ValueError("Choose another group.")
            self.groups[cmd.target].extend(group)
        elif cmd.action == "split":
            selected = set(cmd.ids[1:])
            part = [v for v in group if v.id in selected]
            if not 0 < len(part) < len(group):
                raise ValueError("Tap just the faces to separate.")
            self.groups[uuid4().hex] = part
            self.groups[key] = [v for v in group if v.id not in selected]
            return
        elif cmd.action == "save":
            selected = set(cmd.ids[1:])
            chosen = [v for v in group if v.id in selected]
            if not chosen or not cmd.person:
                raise ValueError("Select faces and a name.")
            if len({self.sources[v.id] for v in chosen}) != len(chosen):
                raise ValueError("Choose only one face per photo.")
            with runtime.people.lock:
                confirm(runtime, cmd.person, chosen)
        del self.groups[key]
        self.centres.pop(key, None)

    def status(self, runtime: CoreRuntime) -> dict[str, Any]:
        result: dict[str, Any] = dict(
            token=self.token,
            done=self.done,
            total=len(self.paths),
            running=self.running,
            error=self.error,
            skips=self.skips.copy() if not self.running else [],
            previews=self.previews.copy() if not self.running else {},
            groups=[],
        )
        if self.running or self.done < len(self.paths):
            return result
        profiles = runtime.learner.profiles()
        cfg = runtime.config.face
        for k, g in sorted(self.groups.items(), key=lambda pair: -len(pair[1])):
            scores = rank(max(g, key=lambda v: v.quality).vector, profiles)
            suggestion = ""
            if (
                scores
                and scores[0][0] >= max(CLUSTER_MIN, cfg.accept + cfg.margin)
                and (len(scores) == 1 or scores[0][0] - scores[1][0] >= cfg.margin)
            ):
                suggestion = scores[0][1]
            result["groups"].append(
                dict(
                    key=k,
                    label=self.labels.get(k),
                    suggestion=suggestion,
                    faces=[dict(id=v.id, photo=v.photo, file=self.sources[v.id]) for v in g],
                )
            )
        return result
