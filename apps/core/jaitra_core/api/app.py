from __future__ import annotations

import asyncio
import json
import logging
import re
import sqlite3
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, closing
from uuid import uuid4

from fastapi import (
    BackgroundTasks,
    FastAPI,
    HTTPException,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse, JSONResponse

from jaitra_core import tuning
from jaitra_core.api.models import (
    CommandEnvelope,
    ErrorEnvelope,
    QuestionRequest,
    StorybookCreateRequest,
    TranscriptionRequest,
)
from jaitra_core.api.recognition import recognition_router
from jaitra_core.identity import (
    CURRENT_MODEL,
    ArcProfile,
    IdentityProfile,
    PersonProfile,
    ProtectedProfile,
    migration_crops,
)
from jaitra_core.learning import Visit
from jaitra_core.observability.logging import log_event, request_id
from jaitra_core.providers import QuestionGenerationError, StorybookNotFound
from jaitra_core.providers.short_story import StoryChoices, write_story
from jaitra_core.runtime import APP_CATALOG, CoreRuntime
from jaitra_core.version import core_version, git_version
from jaitra_core.voice import VoiceUnavailable


def create_app(runtime: CoreRuntime, *, manage_lifecycle: bool = True) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if manage_lifecycle:
            runtime.start()
            runtime.start_background_services()
        try:
            yield
        finally:
            if manage_lifecycle:
                runtime.stop()

    app = FastAPI(title="JAITRA Core", version="1.0", lifespan=lifespan)
    version = git_version(runtime.repository_root)
    running_core = core_version()

    def updates() -> dict[str, object]:
        status = dict.fromkeys(
            ("runningUi", "pending", "lastSwitch", "result", "midActivity"), None
        )
        try:
            path = runtime.repository_root / "releases" / "status.json"
            data = json.loads(path.read_text(encoding="utf8"))
            if isinstance(data, dict):
                status.update({key: data.get(key) for key in status})
        except (OSError, ValueError):
            pass
        return {**status, "coreVersion": running_core}

    @app.get("/api/v1/updates")
    async def update_status() -> dict[str, object]:
        return updates()


    app.include_router(recognition_router(runtime))

    @app.middleware("http")
    async def trace_request(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        supplied = request.headers.get("x-request-id", "")
        trace = supplied if re.fullmatch(r"[a-f0-9-]{36}", supplied) else str(uuid4())
        token = request_id.set(trace)
        started = time.monotonic()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = trace
            return response
        finally:
            route = getattr(request.scope.get("route"), "path", "unknown")
            log_event(
                logging.getLogger(__name__),
                logging.INFO,
                "API_REQUEST",
                "api",
                payload={
                    "route": route,
                    "method": request.method,
                    "status": status,
                    "durationMs": round((time.monotonic() - started) * 1000),
                },
            )
            request_id.reset(token)

    @app.exception_handler(ProtectedProfile)
    async def protected_profile(_: Request, exc: ProtectedProfile) -> JSONResponse:
        return JSONResponse({"detail": "PROFILE_PROTECTED"}, status_code=409)

    @app.get("/api/v1/identity/backups")
    def backup_dates() -> list[str]:
        return runtime.backups.dates()

    @app.post("/api/v1/identity/backups/{name}/restore")
    def restore(name: str) -> dict[str, bool]:
        with runtime.people.lock:
            try:
                runtime.backups.restore(name, runtime.database.migrations_dir)
            except (OSError, RuntimeError, ValueError, sqlite3.Error) as exc:
                raise HTTPException(409, "RESTORE_FAILED") from exc
            runtime.people.cache.clear()
            runtime.learner.tracks.clear()
            runtime.people.migrate_relations()
            if runtime.people.needs_migration():
                runtime.faces.start()
                runtime.people.migrate(runtime.faces.embed)
            return {"restored": True}

    @app.get("/api/v1/identity/jaitra")
    async def get_identity() -> IdentityProfile | None:
        try:
            return await asyncio.to_thread(runtime.identity.read)
        except RuntimeError:
            raise HTTPException(503, "IDENTITY_PROFILE_UNREADABLE") from None

    @app.put("/api/v1/identity/jaitra")
    async def save_identity(profile: IdentityProfile) -> dict[str, bool]:
        await asyncio.to_thread(runtime.identity.save, profile)
        return {"saved": True}

    @app.delete("/api/v1/identity/jaitra")
    async def delete_identity() -> dict[str, bool]:
        await asyncio.to_thread(runtime.identity.delete)
        return {"deleted": True}

    @app.get("/api/v1/identity/people")
    def get_people() -> list[dict[str, object]]:
        result = []
        for profile in runtime.people.read():
            record = profile.model_dump(
                exclude={"album", "crops", "imported", "photo_seed"}, exclude_none=True
            )
            if profile.model == CURRENT_MODEL:
                record["recognition"] = "ready"
                if isinstance(profile, ArcProfile):
                    views = (profile.imported or []) + (
                        profile.album.views if profile.album else []
                    )
                    record["thumbnail"] = next(iter(profile.crops or []), None) or next(
                        (v.photo for v in views if v.photo), None
                    )
                    record["count"] = (
                        len(profile.embeddings) - int(bool(profile.photo_seed)) + len(views)
                    )
                    record["angles"] = sorted({v.key[0] for v in views} | set(profile.angles or []))
            elif migration_crops(profile):
                record["recognition"] = "pending"
            else:
                record["recognition"] = "needsViews"
            result.append(record)
        return result

    @app.put("/api/v1/identity/people")
    async def save_person(profile: PersonProfile) -> dict[str, bool]:
        await asyncio.to_thread(runtime.people.save, profile)
        return {"saved": True}

    @app.delete("/api/v1/identity/people/{person_id}")
    async def delete_person(person_id: str) -> dict[str, bool]:
        try:
            await asyncio.to_thread(runtime.people.delete, person_id)
        except ValueError:
            raise HTTPException(422, "Invalid person ID") from None
        return {"deleted": True}

    @app.post("/api/v1/voice/transcribe")
    async def transcribe(request: TranscriptionRequest) -> dict[str, str]:
        try:
            await asyncio.to_thread(runtime.idle.touch)
            text = await asyncio.to_thread(
                runtime.voice.transcribe, request.audio, request.sample_rate, request.phrases
            )
            return {"text": text}
        except VoiceUnavailable:
            raise HTTPException(status_code=503, detail="VOICE_UNAVAILABLE") from None
        except ValueError:
            raise HTTPException(status_code=422, detail="INVALID_AUDIO") from None

    @app.get("/api/v1/ai-model")
    def ai_models() -> dict[str, object]:
        return runtime.questions.local.settings()

    @app.post("/api/v1/ai-model")
    def choose_model(body: dict[str, str]) -> dict[str, object]:
        try:
            return runtime.questions.local.settings(body.get("model", ""))
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get("/api/v1/learning")
    def learning() -> dict[str, object]:
        with closing(runtime.journal.connect()) as db:
            return runtime.journal.summary(db)

    @app.post("/api/v1/learning")
    def record_visit(visit: Visit) -> None:
        with closing(runtime.journal.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if visit.signature:
                runtime.journal.show(db, visit)
            else:
                db.execute(
                    "UPDATE learning SET correct=coalesce(correct,?) "
                    "WHERE token=? AND child=? AND archived=0",
                    (visit.correct, visit.token, runtime.journal.child),
                )

    @app.delete("/api/v1/learning")
    def reset_learning() -> dict[str, object]:
        with closing(runtime.journal.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            runtime.backups.snapshot()
            db.execute(
                "UPDATE learning SET archived=1 WHERE child=? AND archived=0",
                (runtime.journal.child,),
            )
            return runtime.journal.summary(db)

    @app.post("/api/v1/game-focus")
    async def game_focus(active: bool) -> dict[str, bool]:
        await asyncio.to_thread(runtime.questions.local.pause, active)
        await asyncio.to_thread(runtime.question_bank.pause, active)
        return {"paused": active}

    @app.get("/api/v1/version")
    async def version_info() -> dict[str, object]:
        return {
            "gitVersion": version,
            "coreVersion": running_core,
            "pid": runtime.process.pid,
            "ready": runtime.health.ready,
            **runtime.health.model_dump(mode="json"),
        }

    @app.get("/api/v1/health")
    async def health() -> dict[str, object]:
        return {
            "apiVersion": "1.0",
            "updates": updates(),
            "gitVersion": version,
            "ready": runtime.health.ready,
            **runtime.resources(),
            "localProvider": await asyncio.to_thread(runtime.questions.local.health),
            "questionProvider": runtime.provider_availability.snapshot(),
            "questionRefill": {"running": runtime.refill.running},
            "questionBank": runtime.question_bank.stats(),
            **runtime.health.model_dump(mode="json"),
        }

    @app.get("/api/v1/snapshot")
    async def snapshot(background: BackgroundTasks, connect: bool = False) -> dict[str, object]:
        if connect and runtime.health.ready:
            background.add_task(runtime.idle.touch)
        return runtime.snapshot().model_dump(mode="json", by_alias=True)

    @app.get("/api/v1/tuning")
    async def tuning_summary() -> dict[str, object]:
        return tuning.summary(runtime.database)

    @app.post("/api/v1/tuning")
    async def log_tuning(item: tuning.Event | tuning.Check | tuning.EmotionCount) -> None:
        if isinstance(item, tuning.EmotionCount):
            with runtime.backups.lock:
                tuning.count_emotion(runtime.database, item, runtime.backups.snapshot)
        else:
            tuning.save(runtime.database, item)

    @app.delete("/api/v1/tuning")
    async def clear_tuning() -> None:
        with runtime.database.transaction() as conn:
            conn.execute("DELETE FROM tuning")

    @app.get("/api/v1/stickers")
    async def stickers() -> list[dict[str, object]]:
        return runtime.database.stickers()

    @app.post("/api/v1/stickers/{activity_id}")
    async def earn_sticker(activity_id: str) -> list[dict[str, object]]:
        if activity_id not in {
            "abc_play",
            "road_trip",
            "jaitra_express",
            "letter_trace",
            "wash",
            "builder",
            "night",
            "count_drop",
            "mimo_says",
            "show_fingers",
            "thumbs_quiz",
            "colouring_book",
            "music_pads",
            "key_hunt",
            "type_name",
            "shape_sorter",
            "next_item",
            "set_clock",
            "balloon_pop",
            "freeze_dance",
            "number_hop",
            "make_shape",
            "mouse_maze",
            "jigsaw",
            "day_order",
            "spot_difference",
            "odd_one",
            "build_story",
            "locopilot",
        } and not any(item["activity_id"] == activity_id for item in APP_CATALOG):
            raise HTTPException(status_code=404)
        runtime.database.earn_sticker(activity_id)
        return runtime.database.stickers()

    @app.post("/api/v1/activity")
    async def activity() -> dict[str, bool]:
        await asyncio.to_thread(runtime.note_activity)
        return {"recorded": True}

    @app.get("/api/v1/activities")
    async def activities() -> list[dict[str, str]]:
        return [item.model_dump(by_alias=True) for item in runtime.snapshot().payload.activities]

    @app.post("/api/v1/activities/{activity_id}/question")
    async def generate_question(activity_id: str, request: QuestionRequest) -> JSONResponse:
        try:
            question = await runtime.generate_question(activity_id, request)
        except QuestionGenerationError:
            raise HTTPException(status_code=503, detail="QUESTION_GENERATION_UNAVAILABLE") from None
        return JSONResponse(question.model_dump(mode="json", by_alias=True))

    @app.post("/api/v1/build-story")
    async def build_story(choices: StoryChoices) -> list[str]:
        try:
            return await asyncio.wait_for(
                asyncio.to_thread(write_story, runtime.questions.local, choices), timeout=22
            )
        except (RuntimeError, ValueError, OSError, KeyError, TypeError):
            return []  # The reader supplies its illustrated offline edition.

    @app.post("/api/v1/storybooks", status_code=202)
    async def create_storybook(request: StorybookCreateRequest) -> JSONResponse:
        try:
            story = runtime.start_storybook(request.topic)
        except ValueError:
            raise HTTPException(status_code=422, detail="TOPIC_NOT_ALLOWED") from None
        return JSONResponse(story.model_dump(mode="json", by_alias=True), status_code=202)

    @app.get("/api/v1/storybooks")
    async def storybook_library() -> list[dict[str, object]]:
        return [book.model_dump(mode="json", by_alias=True) for book in runtime.storybook_library()]

    @app.get("/api/v1/storybooks/{story_id}")
    async def storybook(story_id: str) -> JSONResponse:
        try:
            story = runtime.storybook(story_id)
        except StorybookNotFound:
            raise HTTPException(status_code=404, detail="STORYBOOK_NOT_FOUND") from None
        return JSONResponse(story.model_dump(mode="json", by_alias=True))

    @app.get("/api/v1/storybooks/{story_id}/pages/{page_number}/image")
    async def storybook_image(story_id: str, page_number: int) -> FileResponse:
        try:
            path = runtime.storybooks.image_path(story_id, page_number)
        except StorybookNotFound:
            raise HTTPException(status_code=404, detail="STORY_IMAGE_NOT_FOUND") from None
        return FileResponse(path, headers={"Cache-Control": "private"})

    @app.post("/api/v1/commands")
    async def commands(command: CommandEnvelope) -> JSONResponse:
        result = runtime.dispatch(command)
        status = 409 if isinstance(result, ErrorEnvelope) else 200
        return JSONResponse(result.model_dump(mode="json", by_alias=True), status_code=status)

    @app.get("/api/v1/media/{asset_id}")
    async def media(asset_id: str) -> FileResponse:
        path = runtime.catalog.asset_path(asset_id)
        if path is None:
            raise HTTPException(status_code=404, detail="ASSET_NOT_FOUND")
        return FileResponse(path, media_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    @app.websocket("/api/v1/events")
    async def events(websocket: WebSocket) -> None:
        await websocket.accept()
        await asyncio.to_thread(runtime.idle.touch)
        await websocket.send_json(runtime.snapshot().model_dump(mode="json", by_alias=True))
        try:
            while True:
                await websocket.receive_text()
                await asyncio.to_thread(runtime.idle.touch)
        except WebSocketDisconnect:
            return

    return app
