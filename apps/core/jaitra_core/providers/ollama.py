"""Client for the shared local Ollama server."""

import contextlib
import json
import os
import shutil
import subprocess
import threading
import time
import unicodedata
import urllib.request
from pathlib import Path
from typing import Any

from jaitra_core.api.models import GeneratedQuestion, QuestionRequest
from jaitra_core.providers.variety import RNG, local_question_candidates

DEFAULT_ENDPOINT = "http://127.0.0.1:11434"
MODEL = "qwen3:1.7b"


def select_example(activity: str, request: QuestionRequest) -> GeneratedQuestion:
    candidates = [
        q
        for q in local_question_candidates(activity)
        if q.choices
        and (not request.topic or q.topic == request.topic)
        and q.prompt not in request.recent_prompts
    ]
    focused = [q for q in candidates if q.answer[0] in request.weekly_letters]
    return RNG.choice(focused or candidates)


def payload(example: GeneratedQuestion) -> dict[str, Any]:
    values = [c.value for c in example.choices]
    seed = {"prompt": example.prompt, "hint": example.hint, "answer": example.answer}
    instruction = (
        "Rewrite the prompt and hint in this JSON for a four-year-old. "
        "Use a friendly question under 15 words. Preserve every fact, number and emoji. "
        "Keep patterns exactly as given. Never give away a riddle's answer. "
        "Keep the answer field unchanged. Return only the rewritten JSON.\n"
        + json.dumps(seed, ensure_ascii=False)
    )
    return {
        "model": MODEL,
        "prompt": instruction,
        "think": False,
        "stream": False,
        "keep_alive": "10m",
        "options": {"num_ctx": 2048, "num_predict": 160, "temperature": 0.5},
        "format": {
            "type": "object",
            "properties": {
                "prompt": {"type": "string"},
                "hint": {"type": "string"},
                "answer": {"type": "string", "enum": values},
            },
            "required": ["prompt", "hint", "answer"],
            "additionalProperties": False,
        },
    }


def assemble(example: GeneratedQuestion, response: str) -> str:
    data = json.loads(response)
    if data["answer"] != example.answer:
        raise ValueError("changed answer key")
    for field in ("prompt", "hint"):
        text = data[field].casefold().removeprefix("look and answer:")
        if any(marker in text for marker in ("choices:", "correct answer", "answer:", "hint:")):
            raise ValueError("copied instructions")
    if example.activity_id == "counting_numbers" or example.topic == "patterns":
        def symbols(prompt: str) -> list[str]:
            return [c for c in prompt if c.isdigit() or unicodedata.category(c) == "So"]

        if symbols(data["prompt"]) != symbols(example.prompt):
            raise ValueError("changed count or pattern")
    return json.dumps(
        {
            "prompt": data["prompt"],
            "hint": data["hint"],
            "answer": example.answer,
            "choices": [item.model_dump() for item in example.choices],
            "explanation": example.explanation,
            "topic": example.topic,
        }
    )


class Ollama:
    def __init__(self, endpoint: str = DEFAULT_ENDPOINT) -> None:
        self.endpoint = endpoint
        self.paused = threading.Event()
        self.busy = threading.Lock()
        self.next_start = 0.0

    @staticmethod
    def executable() -> Path | None:
        found = shutil.which("ollama.exe")
        if found:
            return Path(found)
        path = Path(os.environ["LOCALAPPDATA"]) / "Programs/Ollama/ollama.exe"
        return path if path.is_file() else None

    @property
    def installed(self) -> bool:
        if self.executable():
            return True
        try:
            return self._has_model()
        except (OSError, ValueError, KeyError, TypeError):
            return False

    def _has_model(self) -> bool:
        return any(m["name"] == MODEL for m in self.api("tags")["models"])

    def _ensure_model(self) -> None:
        try:
            available = self._has_model()
        except OSError:
            exe = self.executable()
            if not exe or time.monotonic() < self.next_start or self.paused.is_set():
                raise
            self.next_start = time.monotonic() + 10
            subprocess.Popen(
                [str(exe), "serve"],
                env={**os.environ, "OLLAMA_HOST": self.endpoint},
                creationflags=subprocess.CREATE_NO_WINDOW,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            for _ in range(20):
                if self.paused.wait(0.1):
                    raise RuntimeError("game active") from None
                try:
                    available = self._has_model()
                    break
                except OSError:
                    continue
            else:
                raise TimeoutError("Ollama startup") from None
        if not available:
            raise RuntimeError(f"Missing model. Run ollama pull {MODEL}")

    def _unload(self) -> None:
        with contextlib.suppress(OSError, ValueError):
            self.api("generate", {"model": MODEL, "keep_alive": 0, "stream": False})

    def pause(self, active: bool) -> None:
        if not active:
            self.paused.clear()
        elif not self.paused.is_set():
            self.paused.set()
            if not self.busy.locked():
                self._unload()

    def api(self, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        req = urllib.request.Request(
            f"{self.endpoint}/api/{path}",
            data=json.dumps(body).encode() if body else None,
            headers={"Content-Type": "application/json"},
        )
        timeout = 0.5 if not body else 3 if body.get("keep_alive") == 0 else 300
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return dict(json.load(response))

    def generate(self, activity: str, request: QuestionRequest) -> str:
        return self.rewrite(select_example(activity, request))

    def rewrite(self, example: GeneratedQuestion) -> str:
        return assemble(example, self.complete(payload(example)))

    def complete(self, body: dict[str, Any]) -> str:
        # A first CUDA load can outlast the interactive deadline. Never queue
        # more work behind it while the caller uses another provider.
        if self.paused.is_set():
            raise RuntimeError("game active")
        if not self.busy.acquire(blocking=False):
            raise RuntimeError("Ollama busy")
        try:
            if self.paused.is_set():
                raise RuntimeError("game active")
            self._ensure_model()
            if self.paused.is_set():
                raise RuntimeError("game active")
            return str(self.api("generate", body)["response"])
        finally:
            self.busy.release()
            if self.paused.is_set():
                self._unload()

    def health(self) -> dict[str, object]:
        vram = 0
        if self.paused.is_set():
            status = "paused"
        elif self.busy.locked():
            status = "generating"
        else:
            try:
                if self._has_model():
                    models = self.api("ps")["models"]
                    loaded = [m for m in models if m["name"] == MODEL]
                    vram = sum(m["size_vram"] for m in loaded)
                    status = "loaded" if loaded else "ready"
                else:
                    status = "missing-model"
            except (OSError, ValueError, KeyError, TypeError):
                status = "unavailable" if self.executable() else "missing"
        return {"status": status, "model": MODEL, "vramBytes": vram}
