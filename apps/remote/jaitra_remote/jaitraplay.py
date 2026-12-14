"""JaitraPlay and Ollama controls, all in the background."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import aiohttp
import psutil

from .config import Config
from .shell import CommandError, run

CORE_TASK = "JaitraPlay Core"
TIMEOUT = aiohttp.ClientTimeout(total=8)


async def _get(url: str, timeout: aiohttp.ClientTimeout = TIMEOUT) -> Any:
    async with aiohttp.ClientSession(timeout=timeout) as s, s.get(url) as r:
        r.raise_for_status()
        return await r.json(content_type=None)


async def _post(url: str, body: Any, timeout: aiohttp.ClientTimeout = TIMEOUT) -> Any:
    async with aiohttp.ClientSession(timeout=timeout) as s, s.post(url, json=body) as r:
        text = await r.text()
        if r.status >= 400:
            raise CommandError(f"{r.status}: {text[:300]}")
        try:
            return json.loads(text) if text else {}
        except ValueError:
            return {"text": text}


async def core_health(cfg: Config) -> dict[str, Any]:
    try:
        data = await _get(cfg.core_url + "/api/v1/health")
        return {"up": True, **(data if isinstance(data, dict) else {"data": data})}
    except Exception as exc:  # noqa: BLE001 - any failure means "down"
        return {"up": False, "error": str(exc)[:200]}


async def core_snapshot(cfg: Config) -> Any:
    return await _get(cfg.core_url + "/api/v1/snapshot")


async def learning(cfg: Config) -> Any:
    return await _get(cfg.core_url + "/api/v1/learning")


async def ai_model(cfg: Config) -> Any:
    return await _get(cfg.core_url + "/api/v1/ai-model")


async def set_ai_model(cfg: Config, model: str) -> Any:
    return await _post(cfg.core_url + "/api/v1/ai-model", {"model": model})


def game_processes(cfg: Config) -> list[psutil.Process]:
    repo = os.path.normcase(cfg.repo_dir)
    found = []
    for p in psutil.process_iter(["exe", "name"]):
        exe = os.path.normcase(p.info.get("exe") or "")
        if exe.startswith(repo) and (p.info.get("name") or "").lower() == "electron.exe":
            found.append(p)
    return found


def game_running(cfg: Config) -> bool:
    return bool(game_processes(cfg))


def close_game(cfg: Config) -> dict[str, Any]:
    procs = game_processes(cfg)
    for p in procs:
        try:
            p.kill()
        except psutil.NoSuchProcess:
            pass
    return {"closed": len(procs)}


async def restart_core() -> str:
    await run(["schtasks", "/End", "/TN", CORE_TASK], timeout=30)
    for p in psutil.process_iter(["name", "cmdline"]):
        name = (p.info.get("name") or "").lower()
        if name == "jaitra-core.exe":
            try:
                p.kill()
            except psutil.NoSuchProcess:
                pass
    code, out, err = await run(["schtasks", "/Run", "/TN", CORE_TASK], timeout=30)
    if code != 0:
        raise CommandError(err or out)
    return "JaitraPlay core restarting"


def config_yaml(cfg: Config) -> Path:
    return Path(cfg.repo_dir) / "config.yaml"


def session_limit(cfg: Config) -> int | None:
    text = config_yaml(cfg).read_text(encoding="utf-8")
    match = re.search(r"^\s*session_minutes:\s*(\S+)", text, re.M)
    if not match or match.group(1) in ("null", "~"):
        return None
    return int(match.group(1))


def set_session_limit(cfg: Config, minutes: int | None) -> str:
    path = config_yaml(cfg)
    text = path.read_text(encoding="utf-8")
    value = "null" if not minutes else str(max(1, min(int(minutes), 240)))
    new, count = re.subn(r"^(\s*session_minutes:\s*)\S+", rf"\g<1>{value}", text, flags=re.M)
    if count == 0:
        if re.search(r"^limits:\s*$", text, re.M):
            new = re.sub(r"^limits:\s*$", f"limits:\n  session_minutes: {value}", text, flags=re.M)
        else:
            new = text.rstrip() + f"\nlimits:\n  session_minutes: {value}\n"
    path.write_text(new, encoding="utf-8")
    return f"Session limit set to {value} (takes effect after core restart)"


# ------------------------------------------------------------------ Ollama


async def ollama_models(cfg: Config) -> Any:
    tags, ps = await _get(cfg.ollama_url + "/api/tags"), await _get(cfg.ollama_url + "/api/ps")
    return {"models": tags.get("models", []), "loaded": ps.get("models", [])}


async def ollama_pull(cfg: Config, name: str) -> Any:
    return await _post(cfg.ollama_url + "/api/pull", {"model": name, "stream": False},
                       timeout=aiohttp.ClientTimeout(total=7200))


async def ollama_delete(cfg: Config, name: str) -> Any:
    async with aiohttp.ClientSession(timeout=TIMEOUT) as s, \
            s.delete(cfg.ollama_url + "/api/delete", json={"model": name}) as r:
        if r.status >= 400:
            raise CommandError(await r.text())
    return {"deleted": name}


async def ollama_unload(cfg: Config) -> Any:
    data = await _get(cfg.ollama_url + "/api/ps")
    for model in data.get("models", []):
        await _post(cfg.ollama_url + "/api/generate", {"model": model["name"], "keep_alive": 0})
    return {"unloaded": [m["name"] for m in data.get("models", [])]}
