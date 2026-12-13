"""Loopback-only Ollama server owned by the question service."""

import contextlib
import json
import os
import subprocess
import threading
import time
import unicodedata
import urllib.request
from pathlib import Path
from typing import Any

import psutil

from jaitra_core.api.models import GeneratedQuestion, QuestionRequest
from jaitra_core.idle import IdleManager
from jaitra_core.providers.variety import RNG, local_question_candidates

HOME = Path(r"C:\Guru\Learning\_codex\tools\ollama")
HOST = "127.0.0.1:11438"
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
    def __init__(self) -> None:
        self.process: subprocess.Popen[bytes] | None = None
        self.idle = IdleManager(600, self._start, self._stop)
        self.paused = threading.Event()
        self.busy = threading.Lock()
        self.failed = False

    @property
    def installed(self) -> bool:
        return (HOME / "ollama.exe").is_file()

    def _start(self) -> None:
        if self.paused.is_set():
            raise RuntimeError("game active")
        (HOME / "cuda-cache").mkdir(exist_ok=True)
        self.process = subprocess.Popen(
            [str(HOME / "ollama.exe"), "serve"],
            env={
                **os.environ,
                "USERPROFILE": str(HOME),
                "CUDA_CACHE_PATH": str(HOME / "cuda-cache"),
                "TEMP": str(HOME),
                "TMP": str(HOME),
                "OLLAMA_HOST": HOST,
                "OLLAMA_MODELS": str(HOME / "models"),
                "OLLAMA_NO_CLOUD": "1",
                "OLLAMA_NUM_PARALLEL": "1",
            },
            creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    def _stop(self) -> None:
        proc, self.process = self.process, None
        if proc and proc.poll() is None:
            try:
                children = psutil.Process(proc.pid).children(recursive=True)
                proc.terminate()
                for child in children:
                    with contextlib.suppress(psutil.NoSuchProcess):
                        child.terminate()
                proc.wait(timeout=3)
            except psutil.NoSuchProcess:
                pass

    def pause(self, active: bool) -> None:
        if active:
            self.paused.set()
            self.idle.stop()
        else:
            self.paused.clear()

    def api(self, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        req = urllib.request.Request(
            f"http://{HOST}/api/{path}",
            data=json.dumps(body).encode() if body else None,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=300 if body else 0.5) as response:
            return dict(json.load(response))

    def generate(self, activity: str, request: QuestionRequest) -> str:
        return self.rewrite(select_example(activity, request))

    def rewrite(self, example: GeneratedQuestion) -> str:
        return assemble(example, self.complete(payload(example)))

    def complete(self, body: dict[str, Any]) -> str:
        # A first CUDA load can outlast the interactive deadline. Never queue
        # more work behind it while the caller uses another provider.
        if not self.busy.acquire(blocking=False):
            raise RuntimeError("Ollama busy")
        try:
            return self._generate(body)
        finally:
            self.busy.release()

    def _generate(self, body: dict[str, Any]) -> str:
        try:
            if self.paused.is_set():
                raise RuntimeError("game active")
            self.idle.touch()
            for _ in range(15):
                if not self.process or self.process.poll() is not None or self.paused.is_set():
                    raise RuntimeError("Ollama stopped")
                try:
                    self.api("version")
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                raise TimeoutError("Ollama startup")
            if self.paused.is_set():
                raise RuntimeError("game active")
            result = self.api("generate", body)
            self.failed = False
            self.idle.touch()
        except Exception:
            self.failed = not self.paused.is_set()
            self.idle.stop()
            raise
        return str(result["response"])

    def health(self) -> dict[str, object]:
        status = (
            "error" if self.failed else "idle" if (HOME / "ollama.exe").is_file() else "missing"
        )
        vram = 0
        if self.paused.is_set():
            status = "paused"
        elif self.busy.locked():
            status = "generating"
        if self.process and not self.paused.is_set():
            try:
                models = self.api("ps")["models"]
                vram = sum(m["size_vram"] for m in models if m["name"] == MODEL)
                if not self.busy.locked():
                    status = "loaded" if vram else "ready"
            except (OSError, ValueError, KeyError, TypeError):
                status = "unavailable"
        return {"status": status, "model": MODEL, "vramBytes": vram}
