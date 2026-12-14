import threading
import time
from datetime import date
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, HTTPException, Path
from pydantic import BaseModel, ConfigDict, Field

from jaitra_core import accuracy, family, tuning
from jaitra_core.album import Observation, album, control, match, quality
from jaitra_core.album import limit as acceptance
from jaitra_core.face_worker import FaceUnavailable
from jaitra_core.faces import decide
from jaitra_core.identity import (
    CURRENT_MODEL,
    ArcProfile,
    PersonMetadata,
    PersonProfile,
    View,
    migration_crops,
)
from jaitra_core.runtime import CoreRuntime

Crop = Annotated[str, Field(min_length=4, max_length=87380)]
PersonId = Annotated[str, Path(pattern=r"^[a-zA-Z0-9-]{1,64}$")]


class Crops(BaseModel):
    model_config = ConfigDict(extra="forbid")
    crops: list[Crop] = Field(min_length=1, max_length=10)


class Probe(Crops):
    observation: Observation | None = None
    verify: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9-]{1,64}$")


class Enrollment(Crops):
    append: bool = False
    angles: list[Annotated[int, Field(ge=-2, le=2)]] | None = Field(default=None, max_length=10)
    crops: list[Crop] = Field(min_length=5, max_length=10)
    # Omit both fields when refreshing an existing profile.
    name: str | None = None
    relationship: str | None = None
    nickname: str | None = None
    side: str | None = None
    views: list[Observation] | None = Field(default=None, min_length=5, max_length=10)


def recognition_router(runtime: CoreRuntime) -> APIRouter:
    router = APIRouter(prefix="/api/v1/identity")

    session: family.Session | None = None
    guard = threading.Lock()

    @router.post("/family")
    def photos(cmd: family.Command) -> dict[str, object]:
        nonlocal session
        with guard:
            try:
                if cmd.action == "combine":
                    with runtime.people.lock:
                        family.combine(runtime, cmd.ids[0], cmd.target)
                    return {}
                if cmd.action == "preview":
                    new = family.Session(cmd)
                    if session:
                        session.pause = True
                    session = new
                if not session or (cmd.action != "preview" and cmd.token != session.token):
                    return {"error": "Import expired. Choose the folder again."}
                with session.lock:
                    if cmd.action in {"cancel", "finish"}:
                        session.pause = True
                        session.previews.clear()
                        session.groups.clear()
                        session.centres.clear()
                        session = None
                        return {}
                    if cmd.action == "start" and not session.running:
                        session.pause = False
                        session.error = ""
                        session.running = True
                        threading.Thread(target=session.run, args=(runtime,), daemon=True).start()
                    if cmd.action == "pause":
                        session.pause = True
                    if cmd.action in {"merge", "split", "save", "skip"}:
                        session.review(runtime, cmd)
                    return session.status(runtime)
            except (IndexError, KeyError, OSError):
                return {"error": "Unable to read selection. Please try again."}
            except ValueError as exc:
                return {"error": str(exc)}

    def people() -> list[PersonProfile | ArcProfile]:
        try:
            return runtime.people.read()
        except RuntimeError as exc:
            raise HTTPException(503, "PEOPLE_PROFILES_UNREADABLE") from exc

    def legacy_child() -> bool:
        try:
            return runtime.identity.read() is not None
        except RuntimeError as exc:
            raise HTTPException(503, "IDENTITY_PROFILE_UNREADABLE") from exc

    def infer(request: Crops) -> tuple[list[list[float]], str]:
        try:
            if runtime.health.ready:
                runtime.idle.touch()
            return runtime.faces.embed(request.crops)
        except ValueError as exc:
            raise HTTPException(422, "INVALID_FACE_CROP") from exc
        except FaceUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(503, "FACE_ENGINE_UNAVAILABLE") from exc

    @router.get("/learning")
    def learning() -> bool:
        today = date.today().isoformat()
        return any(album(p).enabled and album(p).pause != today for p in runtime.learner.profiles())

    @router.get("/accuracy")
    def recognition_accuracy() -> list[dict[str, object]]:
        profiles = runtime.learner.profiles()
        cfg = runtime.config.face
        return [
            {
                "name": p.name,
                "before": accuracy.estimate(p, profiles, cfg, cfg.accept),
                "after": accuracy.estimate(p, profiles, cfg, acceptance(p, cfg)),
            }
            for p in profiles
        ]

    @router.post("/people/{person_id}/album/{action}")
    def manage(person_id: PersonId, action: str) -> dict[str, object]:
        learner = runtime.learner
        with runtime.people.lock:
            profiles = learner.profiles()
            p = next((q for q in profiles if q.id == person_id), None)
            if not p:
                raise HTTPException(404, "PERSON_NOT_FOUND")
            a = album(p).model_copy(deep=True)
            if action != "get":
                if action not in {
                    "toggle",
                    "pause",
                    "undo",
                    "reset",
                    "photos",
                } and not action.startswith("remove-"):
                    raise HTTPException(422, "INVALID_ACTION")
                runtime.backups.snapshot()
                control(a, action)
                learner.tracks.clear()
                learner.save(p, a, profiles, 0.0)
            return {
                "enabled": a.enabled,
                "paused": a.pause == date.today().isoformat(),
                "views": [s.model_dump(include={"key", "photo", "trusted", "id"}) for s in a.views],
            }

    @router.post("/embed")
    def embed(request: Probe, background: BackgroundTasks) -> dict[str, object]:
        import numpy as np

        vectors, provider = infer(request)
        profiles = people()
        legacy = [p.id for p in profiles if p.model != CURRENT_MODEL and not migration_crops(p)]
        if not any(p.id == "jaitra" for p in profiles) and legacy_child():
            legacy.append("jaitra")
        gallery = [
            (p, np.asarray(p.embeddings))
            for p in profiles
            if isinstance(p, ArcProfile) and p.model == CURRENT_MODEL
        ]
        results = []
        for vector in vectors:
            cfg = runtime.config.face
            matches = {p.id: match(p, vector, request.observation, cfg) for p, _ in gallery}
            scores = [(value[0], key) for key, value in matches.items()]
            if not scores:
                results.append({**decide([], cfg), "provider": provider})
                continue
            best, winner = max(scores)
            profile = next(p for p, _ in gallery if p.id == winner)
            threshold = acceptance(profile, cfg)
            if request.observation and len(vectors) == 1 and not request.verify:
                rival = max((s for s, k in scores if k != winner), default=-1.0)
                background.add_task(
                    runtime.learner.observe,
                    profile,
                    request.observation,
                    vector,
                    request.crops[0],
                    matches[winner][1],
                    rival,
                )
            for target, samples in gallery:
                if target.id != request.verify:
                    continue
                # Hold out each view and compare it with its nearest remaining neighbour.
                similarities = samples @ samples.T
                np.fill_diagonal(similarities, -1)
                held_out = float(np.median(similarities.max(axis=1)))
                live = next(score for score, key in scores if key == target.id)
                limit = target.threshold if target.threshold is not None else cfg.accept
                candidate = max(cfg.reject + 0.05, cfg.accept - 0.08, held_out - 0.04)
                clear = all(key == winner or best - score >= cfg.margin for score, key in scores)
                if target.id == winner and clear and candidate <= live < limit:
                    with runtime.people.lock:
                        if target in people():
                            threshold = limit = candidate
                            runtime.people.save(target.model_copy(update={"threshold": limit}))
                if runtime.health.ready:
                    tuning.save(
                        runtime.database,
                        tuning.FaceCheck(similarity=live, held_out=held_out, threshold=limit),
                    )
            result = decide(scores, cfg.model_copy(update={"accept": threshold}))
            if result["name"]:
                result.update(name=profile.name, personId=winner)
            results.append({**result, "provider": provider})
        return {"results": results, "needsReenrollment": legacy}

    @router.patch("/people")
    def rename(metadata: PersonMetadata) -> dict[str, bool]:
        with runtime.people.lock:
            old = next((p for p in people() if p.id == metadata.id), None)
            if old is None:
                raise HTTPException(404, "PERSON_NOT_FOUND")
            if any(
                p.id != metadata.id and p.name.casefold() == metadata.name.strip().casefold()
                for p in people()
            ) or (metadata.id != "jaitra" and metadata.name.strip().casefold() == "jaitra"):
                raise HTTPException(409, "DUPLICATE_NAME")
            fields = metadata.model_dump()
            if (
                "nickname" not in metadata.model_fields_set
                and old.relationship == metadata.relationship
            ):
                fields["nickname"] = old.nickname
            runtime.people.save(old.model_copy(update=fields))
        return {"saved": True}

    @router.post("/people/{person_id}/enroll")
    def enroll(person_id: PersonId, request: Enrollment) -> dict[str, object]:
        old = next((p for p in people() if p.id == person_id), None)
        default_name = old.name if old else None
        if old is None and person_id == "jaitra" and legacy_child():
            default_name = "Jaitra"
        try:
            metadata = PersonMetadata.model_validate(
                {
                    "id": person_id,
                    "nickname": request.nickname
                    if request.nickname is not None
                    else (old.nickname if old else None),
                    "name": request.name if request.name is not None else default_name,
                    "relationship": request.relationship
                    if request.relationship is not None
                    else (old.relationship if old else "other"),
                    "side": request.side
                    if request.side is not None
                    else (old.side if old else None),
                }
            )
        except ValueError as exc:
            raise HTTPException(422, "INVALID_PERSON") from exc
        metrics: list[tuple[float, int]] = []
        if request.views:
            if (
                len(request.views) != len(request.crops)
                or len({view.track for view in request.views}) != 1
                or len(set(request.crops)) != len(request.crops)
                or any(
                    a.time >= b.time for a, b in zip(request.views, request.views[1:], strict=False)
                )
            ):
                raise HTTPException(422, "INVALID_VIEWS")
            try:
                for crop, view in zip(request.crops, request.views, strict=True):
                    metric = quality(crop, view)
                    if metric is None:
                        raise HTTPException(422, "INVALID_VIEWS")
                    metrics.append(metric)
            except ValueError as exc:
                raise HTTPException(422, "INVALID_FACE_CROP") from exc
        vectors, provider = infer(request)
        with runtime.people.lock:
            if next((p for p in people() if p.id == person_id), None) != old:
                raise HTTPException(409, "PROFILE_CHANGED")
            if request.views and (
                metadata.name.casefold() in {"unknown", "checking…"}
                or (metadata.name.casefold() == "jaitra" and person_id != "jaitra")
                or any(
                    p.id != person_id and p.name.casefold() == metadata.name.casefold()
                    for p in people()
                )
            ):
                raise HTTPException(409, "DUPLICATE_NAME")
            profiles = runtime.learner.profiles()
            cfg = runtime.config.face
            try:
                family.check(vectors, profiles, person_id, cfg)
            except ValueError as exc:
                raise HTTPException(409, "TOO_SIMILAR") from exc
            crops = request.crops
            angles = request.angles
            if request.views and isinstance(old, ArcProfile) and old.model == CURRENT_MODEL:
                import numpy as np

                anchors = np.asarray(accuracy.samples(old))
                if min(float(max(anchors @ v)) for v in vectors) < cfg.reject:
                    raise HTTPException(409, "TOO_SIMILAR")
                imported = list(old.imported or [])
                for view, vector, crop, metric in zip(
                    request.views, vectors, crops, metrics, strict=True
                ):
                    if len(imported) >= 20:
                        raise HTTPException(409, "ALBUM_FULL")
                    imported.append(
                        View(
                            id=uuid4().hex,
                            vector=vector,
                            photo=crop,
                            key=(*view.pose(), metric[1], view.distance),
                            quality=metric[0],
                            created=time.time(),
                            session=view.track,
                            trusted=True,
                        )
                    )
                updated = old.model_copy(
                    update={
                        **metadata.model_dump(),
                        "imported": imported,
                        "angles": sorted(set((old.angles or []) + (angles or []))),
                        "album": old.album.model_copy(update={"limit": None})
                        if old.album
                        else None,
                    }
                )
                threshold = accuracy.estimate(updated, profiles, cfg, acceptance(old, cfg))[
                    "suggested"
                ]
                updated.threshold = threshold
                runtime.people.save(updated)
                runtime.learner.tracks.clear()
                return {"id": person_id, "provider": provider, "count": len(vectors)}
            if (
                isinstance(old, ArcProfile)
                and not old.photo_seed
                and old.model == CURRENT_MODEL
                and (request.append or old.main_player)
            ):
                angles = sorted(set((old.angles or []) + (angles or []))) or None
                if old.main_player:
                    # The first six anchors survive every refresh, even without original photos.
                    vectors = old.embeddings[:6] + vectors
                    crops = (
                        old.crops[:6] if old.crops and len(old.crops) == len(old.embeddings) else []
                    ) + crops
                else:
                    vectors = (old.embeddings + vectors)[-10:]
                    crops = ((old.crops or []) + crops)[-10:]
            previous = old.album if isinstance(old, ArcProfile) else None
            if previous and not request.append:
                previous = previous.model_copy(update={"views": [], "limit": None})
            runtime.learner.tracks.clear()
            updated = ArcProfile(
                **metadata.model_dump(),
                embeddings=vectors,
                crops=crops,
                album=previous,
                angles=angles,
                imported=old.imported if isinstance(old, ArcProfile) else None,
            )
            if request.views:
                suggested = accuracy.estimate(updated, profiles, cfg, cfg.accept)["suggested"]
                updated.threshold = suggested
            runtime.people.save(updated)
        return {"id": person_id, "provider": provider, "count": len(vectors)}

    return router
