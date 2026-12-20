from __future__ import annotations

import asyncio
import json
import logging
import threading
from pathlib import Path

import psutil

from jaitra_core import __version__, tuning
from jaitra_core.album import Learner
from jaitra_core.api.models import (
    ActivityDescriptor,
    CapabilitySnapshot,
    CommandEnvelope,
    CommandResult,
    ErrorDetail,
    ErrorEnvelope,
    GeneratedQuestion,
    QuestionRequest,
    SnapshotPayload,
    StateSnapshot,
    StorybookLibraryItem,
    StorybookSnapshot,
)
from jaitra_core.config import AppConfig
from jaitra_core.content import ContentCatalog
from jaitra_core.face_worker import FaceWorker
from jaitra_core.identity import IdentityStore, PeopleStore
from jaitra_core.idle import IdleManager
from jaitra_core.learning import Journal
from jaitra_core.observability import ComponentHealth, HealthModel, HealthState, log_event
from jaitra_core.paths import data_root
from jaitra_core.persistence import Database
from jaitra_core.providers import (
    AiQuestionService,
    ProviderAvailabilityService,
    QuestionBank,
    QuestionGenerationError,
    StorybookService,
)
from jaitra_core.providers.fresh import deliver
from jaitra_core.providers.healthcheck import HealthScheduler
from jaitra_core.providers.refill import GAMES, Refill
from jaitra_core.providers.variety import repeats_question, shuffle_question_choices
from jaitra_core.state import StateMachine, TransitionError
from jaitra_core.voice import VoiceService

logger = logging.getLogger(__name__)

APP_CATALOG = (
    {
        "activity_id": "picture_guess",
        "title": "Look & Guess",
        "description": "Explore pictures, counting and odd-one-out puzzles.",
        "icon": "🐘",
    },
    {
        "activity_id": "memory_cards",
        "title": "Find the Pairs",
        "description": "Turn over cards and find every pair.",
        "icon": "🃏",
    },
    {
        "activity_id": "riddle_guess",
        "title": "Guess It!",
        "description": "Solve riddles and explore colours, maps and patterns.",
        "icon": "❓",
    },
    {
        "activity_id": "storybook",
        "title": "Storybook",
        "description": "Create and explore a new illustrated story.",
        "icon": "📖",
    },
    {
        "activity_id": "tell_time",
        "title": "What's the Time?",
        "description": "Read a big clock, from whole hours to five-minute steps.",
        "icon": "🕒",
    },
    {
        "activity_id": "counting_numbers",
        "title": "Count It!",
        "description": "Count pictures and compare numbers.",
        "icon": "🔢",
    },
    {
        "activity_id": "shapes_sorting",
        "title": "Shapes",
        "description": "Find shapes, the odd one out and opposites.",
        "icon": "🔶",
    },
    {
        "activity_id": "rhyme_time",
        "title": "Sing & Rhyme",
        "description": "Find words that sound alike.",
        "icon": "🎵",
    },
    {
        "activity_id": "good_manners",
        "title": "Kind Words",
        "description": "Choose kind words and recognise feelings.",
        "icon": "🤝",
    },
    {
        "activity_id": "animal_sounds",
        "title": "Animal Sounds",
        "description": "Match animals with their sounds.",
        "icon": "🐮",
    },
    {
        "activity_id": "daily_routine",
        "title": "My Day",
        "description": "Choose what to do next each day.",
        "icon": "🌞",
    },
    {
        "activity_id": "air_writing",
        "title": "Air Writing",
        "description": "Trace letters in the air and see your hand path glow.",
        "icon": "✍️",
    },
    {
        "activity_id": "sound_hunt",
        "title": "Sound Hunt",
        "description": "Find real things whose names begin with a chosen sound.",
        "icon": "🔎",
    },
    {
        "activity_id": "co_reading",
        "title": "Read With Mimo",
        "description": "Read one big word while Mimo helps with the sentence.",
        "icon": "📚",
    },
    {
        "activity_id": "letter_labels",
        "title": "Letter Labels",
        "description": "Walk to printed word labels placed around the real room.",
        "icon": "🏷️",
    },
    {
        "activity_id": "body_letters",
        "title": "Body Letters",
        "description": "Make letter shapes using arms, legs and the camera.",
        "icon": "🤸",
    },
    {
        "activity_id": "two_letter_words",
        "title": "Two-Letter Words",
        "description": "Stretch two sounds, blend them and choose the word.",
        "icon": "🔤",
    },
    {
        "activity_id": "word_cards",
        "title": "Build With Letter Cards",
        "description": "Build short words using printed, foam or magnetic letters.",
        "icon": "🧩",
    },
)
LOCAL_ONLY_ACTIVITIES = {
    "rhyme_time",
    "good_manners",
    "counting_numbers",
    "shapes_sorting",
    "animal_sounds",
    "daily_routine",
}
QUESTION_ACTIVITY_IDS = {
    "picture_guess",
    "colours_shapes",
    "memory_cards",
    "riddle_guess",
} | LOCAL_ONLY_ACTIVITIES


class CoreRuntime:
    def __init__(self, config: AppConfig, *, repository_root: Path) -> None:
        self.config = config
        self.repository_root = repository_root
        self.health = HealthModel()
        self.voice = VoiceService(self._resolve(config.voice.model_path), config.voice.enabled)
        self.state_machine = StateMachine()
        state_dir = self._resolve(config.paths.state_dir)
        self.identity = IdentityStore(state_dir)
        self.backups = self.identity.backups
        self.people = PeopleStore(state_dir, self.backups)
        self.faces = FaceWorker()
        self.process = psutil.Process()
        self.process.cpu_percent()
        self.scheduler = HealthScheduler(repository_root, state_dir, data_root() / "secrets")
        self.idle = IdleManager(config.server.idle_seconds, self._load, self._unload)
        self.database = Database(
            state_dir / "jaitra.db", self._resolve(config.paths.migrations_dir)
        )
        self.learner = Learner(self.people,config.face,self.database)
        self.catalog = ContentCatalog(self._resolve(config.paths.content_dir))
        self.questions = AiQuestionService(repository_root, config.ollama_endpoint)
        self.journal = Journal(self.database.path, config.child.display_name)
        self.refill = Refill(self.questions.local, self.journal)
        self.question_bank = QuestionBank(state_dir / "question-bank")
        self.provider_availability = ProviderAvailabilityService(self.questions, state_dir)
        self.storybooks = StorybookService(repository_root, state_dir)
        self._question_lock = asyncio.Lock()
        self.enabled_activities: list[str] = []

    def start(self) -> None:
        try:
            existing_db = self.database.path.exists()
            if existing_db or (self.backups.state / "identity").exists():
                self.backups.snapshot()
            self.database.open()
            self.database.migrate(__version__)
            tuning.prune(self.database)
            self.database.record_settings(self.config.digest(), self.config.normalized_json())
            if not self.database.integrity_check():
                raise RuntimeError("database integrity check failed")
            if not existing_db:
                self.backups.snapshot()
            self.people.migrate_relations()
            if self.people.needs_migration():
                self.idle.touch()
            self.health.storage = ComponentHealth(state=HealthState.HEALTHY)

            reports = self.catalog.load()
            valid_reports = [report for report in reports if report.valid]
            requested = set(self.config.activities.enabled)
            available = {item for report in valid_reports for item in report.enabled_activities}
            self.enabled_activities = sorted(requested & available)
            if not self.enabled_activities:
                raise RuntimeError("no configured activity has a valid content pool")
            self.health.content = ComponentHealth(
                state=HealthState.HEALTHY
                if len(valid_reports) == len(reports)
                else HealthState.DEGRADED,
                reason_code=None if len(valid_reports) == len(reports) else "CONTENT_PARTIAL",
            )
            self.state_machine.mark_ready()
            self.health.core = ComponentHealth(state=HealthState.HEALTHY)
            log_event(logger, logging.INFO, "CORE_READY", "runtime")
        except Exception as exc:
            self.health.core = ComponentHealth(
                state=HealthState.FATAL, reason_code="BOOTSTRAP_FAILED"
            )
            self.state_machine.mark_fatal()
            log_event(
                logger,
                logging.ERROR,
                "CORE_FATAL",
                "runtime",
                reason_code="BOOTSTRAP_FAILED",
                payload={"error": f"{type(exc).__name__}: {exc}"},
            )
            logger.exception("Core bootstrap failed")

    def start_background_services(self) -> None:
        if self.health.ready:
            threading.Thread(target=self.backups.daily, daemon=True).start()
            self.provider_availability.start()
            self.scheduler.start()
            self.refill.start()

    def _load(self) -> None:
        self.question_bank.start()
        self.voice.start()
        self.faces.start()
        self.people.migrate(self.faces.embed)

    def _unload(self) -> None:
        self.faces.close()
        self.voice.stop()
        self.question_bank.stop()
        try:
            self.learner.idle()
        except Exception:
            logger.exception("Album review failed")

    def resources(self) -> dict[str, object]:
        memory = self.process.memory_info().rss
        cpu = self.process.cpu_percent()
        worker = self.faces.process
        if worker:
            try:
                memory += worker.memory_info().rss
                cpu += worker.cpu_percent()
            except psutil.NoSuchProcess:
                worker = None
        return {
            "memoryBytes": memory,
            "cpuPercent": cpu,
            "loaded": {
                "face": worker is not None,
                "voice": self.voice.available,
                "questionBank": self.question_bank.running,
            },
        }

    def note_activity(self) -> None:
        self.provider_availability.note_activity()
        self.idle.touch()

    def stop(self) -> None:
        self.refill.stop.set()
        self.backups.stop.set()
        self.scheduler.stopped.set()
        # Stop submitting work without evicting a shared server model on shutdown.
        self.questions.local.paused.set()
        self.provider_availability.stop()
        self.idle.stop()
        self.storybooks.stop()
        self.database.close()

    def snapshot(self) -> StateSnapshot:
        return StateSnapshot(
            payload=SnapshotPayload(
                appState=self.state_machine.state,
                childDisplayName=self.config.child.display_name,
                companionName=self.config.companion.name,
                capabilities=CapabilitySnapshot(
                    voice="AVAILABLE" if self.voice.available else "DISABLED"
                ),
                activities=[
                    ActivityDescriptor(
                        activityId=item["activity_id"],
                        title=item["title"],
                        description=item["description"],
                        icon=item["icon"],
                        availability="AVAILABLE",
                        requiresRoomMode=item["activity_id"]
                        in {"body_letters", "air_writing", "letter_labels", "sound_hunt"},
                    )
                    for item in APP_CATALOG
                ],
            )
        )

    async def generate_question(
        self, activity_id: str, request: QuestionRequest
    ) -> GeneratedQuestion:
        if request.fresh and activity_id in GAMES:
            if request.topic and activity_id != "riddle_guess":
                raise QuestionGenerationError("topics are only supported for riddles")
            if activity_id == "riddle_guess" and not request.topic:
                request = request.model_copy(update={"topic": "patterns"})
            if request.previous_prompt and request.needed_hint:
                self.database.record_hint_used(activity_id, request.previous_prompt)
            return await asyncio.to_thread(
                deliver, self.journal, activity_id, request,
                self.refill.queue(activity_id, request.topic),
            )
        if activity_id not in QUESTION_ACTIVITY_IDS:
            raise QuestionGenerationError("unsupported activity")
        if request.topic is not None and activity_id != "riddle_guess":
            raise QuestionGenerationError("topics are only supported for riddles")
        await asyncio.to_thread(self.idle.touch)
        async with self._question_lock:
            history = [
                GeneratedQuestion.model_validate_json(raw)
                for raw in self.database.recent_questions()
            ]
            if request.previous_prompt and request.needed_hint:
                self.database.record_hint_used(activity_id, request.previous_prompt)
            # History belongs to the appliance, including questions from other games.
            recent = list(dict.fromkeys([item.prompt for item in history] + request.recent_prompts))
            adapted = request.model_copy(update={"recent_prompts": recent})
            providers = self.provider_availability.candidates()
            if activity_id in LOCAL_ONLY_ACTIVITIES:
                providers.clear()
            if not self.questions.local.paused.is_set() and self.questions.local.installed:
                providers.insert(0, "local")
            for provider in providers:
                if self.questions.local.paused.is_set():
                    question = self.question_bank.take(activity_id, history, request.topic)
                    break
                try:
                    question = await self.questions.generate_with(provider, activity_id, adapted)
                except QuestionGenerationError:
                    if provider != "local":
                        self.provider_availability.mark_failed(provider)
                    continue
                if not repeats_question(question, history, recent):
                    self.question_bank.record_displayed(question)
                    break
            else:
                question = self.question_bank.take(activity_id, history, request.topic)
            # Stored local riddles deliberately keep a canonical order. Randomize at
            # delivery so neither local nor provider questions reveal the answer by
            # always placing it in the first button.
            question = shuffle_question_choices(question)
            self.database.record_question(activity_id, question.model_dump_json(by_alias=True))
            return question

    def start_storybook(self, topic: str | None) -> StorybookSnapshot:
        return self.storybooks.start(topic)

    def storybook(self, story_id: str) -> StorybookSnapshot:
        return self.storybooks.get(story_id)

    def storybook_library(self) -> list[StorybookLibraryItem]:
        return self.storybooks.list_books()

    def dispatch(self, command: CommandEnvelope) -> CommandResult | ErrorEnvelope:
        connection = self.database.connection
        if connection is None:
            raise RuntimeError("runtime is not started")
        existing = connection.execute(
            "SELECT result_json FROM command_receipts WHERE request_id = ?",
            (str(command.request_id),),
        ).fetchone()
        if existing:
            data = json.loads(existing["result_json"])
            if data.get("type") == "ERROR":
                return ErrorEnvelope.model_validate(data)
            return CommandResult.model_validate(data)

        try:
            state = self.state_machine.dispatch(command.type)
            result: CommandResult | ErrorEnvelope = CommandResult(
                requestId=command.request_id,
                resultCode="STATE_CHANGED",
                payload={"appState": state},
            )
        except TransitionError as exc:
            result = ErrorEnvelope(
                requestId=command.request_id,
                error=ErrorDetail(code=exc.code, reasonCode="CMD_004"),
            )

        serialized = result.model_dump_json(by_alias=True)
        with self.database.transaction() as transaction:
            transaction.execute(
                "INSERT INTO command_receipts(request_id, command_type, result_code, result_json) "
                "VALUES (?, ?, ?, ?)",
                (
                    str(command.request_id),
                    command.type,
                    "OK" if isinstance(result, CommandResult) else result.error.code,
                    serialized,
                ),
            )
        return result

    def _resolve(self, path: Path) -> Path:
        return path if path.is_absolute() else self.repository_root / path
