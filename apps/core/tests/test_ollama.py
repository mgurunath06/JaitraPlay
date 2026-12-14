import json
from pathlib import Path
from typing import Any
from unittest.mock import Mock

import anyio
import pytest
from jaitra_core.api.models import QuestionRequest
from jaitra_core.config import AppConfig
from jaitra_core.providers import ollama
from jaitra_core.providers.questions import AiQuestionService, QuestionGenerationError
from jaitra_core.runtime import CoreRuntime


def test_local_schema_and_answer_guard(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    service = AiQuestionService(tmp_path)
    req = QuestionRequest(topic="objects", weeklyLetters="b")
    example = ollama.select_example("riddle_guess", req)
    assert example.answer.startswith("b")
    monkeypatch.setattr(ollama, "select_example", lambda *_: example)
    local = service.local
    answer = example.answer

    def api(path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        if path == "tags":
            return {"models": [{"name": ollama.DEFAULT_MODEL, "size": 123}]}
        if path == "ps":
            return {"models": [{"name": ollama.DEFAULT_MODEL, "size_vram": 123}]}
        assert path == "generate" and body
        assert body["format"]["required"] == ["prompt", "hint", "answer"]
        assert body["keep_alive"] == "10m"
        return {
            "response": json.dumps(
                {
                    "prompt": example.prompt,
                    "hint": example.hint,
                    "answer": answer,
                }
            )
        }

    monkeypatch.setattr(local, "api", api)
    result = anyio.run(service.generate, "riddle_guess", req)
    assert result.provider == "local" and result.answer == answer
    assert local.health()["vramBytes"] == 123
    answer = "wrong"
    with pytest.raises(QuestionGenerationError):
        anyio.run(service.generate_with, "local", "riddle_guess", req)


def test_game_pause_and_order(
    config: AppConfig, repository_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    runtime = CoreRuntime(config, repository_root=repository_root)
    monkeypatch.setattr(ollama.Ollama, "installed", True)
    calls = []

    async def fail(name: str, *_: object) -> None:
        calls.append(name)
        raise QuestionGenerationError("offline")

    monkeypatch.setattr(runtime.questions, "generate_with", fail)
    runtime.start()
    try:
        for name in ("openrouter", "startupapi", "mwapi"):
            runtime.provider_availability.mark_available(name)
        runtime.idle.touch()
        runtime.questions.local.pause(True)
        runtime.question_bank.pause(True)
        assert runtime.questions.local.health()["status"] == "paused"
        assert not runtime.question_bank._refill_locked()
        anyio.run(runtime.generate_question, "picture_guess", QuestionRequest())
        assert not calls
        runtime.questions.local.pause(False)
        runtime.question_bank.pause(False)
        question = anyio.run(runtime.generate_question, "picture_guess", QuestionRequest())
        assert calls == ["local", "mwapi", "startupapi", "openrouter"]
        assert question.choices
    finally:
        runtime.stop()


def test_local_preserves_counts_and_rejects_answer_leaks() -> None:
    example = ollama.select_example("counting_numbers", QuestionRequest()).model_copy(
        update={"prompt": "Look and answer: How many? 🌼 🌼"}
    )
    data = {"prompt": example.prompt, "hint": example.hint, "answer": example.answer}
    ollama.assemble(example, json.dumps(data))
    with pytest.raises(ValueError, match="changed count"):
        ollama.assemble(example, json.dumps({**data, "prompt": "How many? 🌼"}))
    with pytest.raises(ValueError, match="copied instructions"):
        ollama.assemble(example, json.dumps({**data, "hint": "Answer: two"}))


def test_missing_model_and_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    local = ollama.Ollama()
    requests = []

    def api(path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        if path == "tags":
            return {"models": []}
        requests.append((path, body))
        return {}

    monkeypatch.setattr(local, "api", api)
    assert local.health()["status"] == "missing-model"
    with pytest.raises(RuntimeError, match="ollama pull"):
        local.complete({})
    local.pause(True)
    with pytest.raises(RuntimeError, match="game active"):
        local.complete({})
    local.pause(False)
    assert requests == []


def test_start_only_if_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    local = ollama.Ollama("http://localhost:11435")
    exe = Path("Programs/Ollama/ollama.exe")
    start = Mock()
    monkeypatch.setattr(local, "executable", lambda: exe)
    monkeypatch.setattr(ollama.subprocess, "Popen", start)
    monkeypatch.setattr(local, "_active_model", Mock(side_effect=[OSError(), "a", "a"]))
    local._ensure_model()
    local._ensure_model()
    start.assert_called_once()
    assert start.call_args.args[0] == [str(exe), "serve"]
    assert start.call_args.kwargs["env"]["OLLAMA_HOST"] == local.endpoint


def test_model_settings_and_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    local = ollama.Ollama()
    models = {"other": 10, "qwen3:8b": 5_000_000_000}
    assert local.resolve(models) is None
    models.update({"qwen3:4b": 2500, "qwen3:small": 500})
    assert local.resolve(models) == "qwen3:small"
    models["qwen3:1.7b"] = 1300
    assert local.resolve(models) == "qwen3:1.7b"
    monkeypatch.setattr(local, "models", lambda: models)
    with pytest.raises(ValueError):
        local.settings("qwen3:8b")
    assert local.settings("qwen3:4b")["active"] == "qwen3:4b"
    restored = ollama.Ollama()
    assert restored.resolve(models) == "qwen3:4b"
    del models["qwen3:4b"]
    assert restored.resolve(models) == "qwen3:1.7b"


def test_unload_without_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    import threading

    local = ollama.Ollama()
    started = threading.Event()
    release = threading.Event()
    monkeypatch.setattr(local, "models", lambda: {"qwen3:small": 500})

    def api(path: str, body: dict[str, Any]) -> dict[str, Any]:
        assert body["model"] == "qwen3:small"
        if body.get("keep_alive") == 0:
            started.set()
            release.wait(3)
        return {"response": "ok"}

    monkeypatch.setattr(local, "api", api)
    assert local.complete({}) == "ok"
    try:
        local.pause(True)
        assert started.wait(1) and local.busy.locked()
        with pytest.raises(RuntimeError, match="game active"):
            local.complete({})
    finally:
        release.set()
