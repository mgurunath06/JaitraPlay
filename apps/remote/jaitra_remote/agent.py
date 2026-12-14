"""Guardian agent: the always-on SYSTEM process behind the dashboard.

Binds to 127.0.0.1 only. `tailscale serve` publishes it on the tailnet over HTTPS and adds the
caller's Tailscale identity. Every request needs an allowed identity plus a PIN-unlocked session.
"""

from __future__ import annotations

import asyncio
import json
import logging
import logging.handlers
import os
import shutil
import sys
import time
import uuid
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import aiohttp
from aiohttp import WSMsgType, web

from . import __version__, files, jaitraplay, sshkeys, system
from .alerts import Monitor, send_mail
from .auth import COOKIE, SESSION_HOURS, Guard, SessionLog, identity, make_token, read_token
from .config import (
    Config,
    data_dir,
    hash_pin,
    helper_dir,
    load_config,
    log_dir,
    protect,
    save_config,
    valid_pin,
)
from .shell import CommandError, ps, run

log = logging.getLogger("jaitra_remote.agent")
WEB_DIR = Path(__file__).resolve().parent.parent / "web"
PUBLIC = {"/api/login", "/api/whoami"}

Handler = Callable[[web.Request], Awaitable[web.StreamResponse]]


# ------------------------------------------------------------------ jobs (long operations)


class Jobs:
    def __init__(self) -> None:
        self.items: dict[str, dict[str, Any]] = {}

    def start(self, name: str, coro: Awaitable[Any]) -> dict[str, Any]:
        job_id = uuid.uuid4().hex[:10]
        job = {"id": job_id, "name": name, "status": "running", "started": time.time(),
               "ended": None, "result": None}
        self.items[job_id] = job

        async def runner() -> None:
            try:
                job["result"] = await coro
                job["status"] = "done"
            except Exception as exc:  # noqa: BLE001
                job["result"] = str(exc)
                job["status"] = "failed"
            job["ended"] = time.time()

        asyncio.get_running_loop().create_task(runner())
        if len(self.items) > 50:
            for old in sorted(self.items.values(), key=lambda j: j["started"])[:-50]:
                self.items.pop(old["id"], None)
        return job


# ------------------------------------------------------------------ helper (user session) client


class Helper:
    def info_file(self) -> dict[str, Any] | None:
        path = helper_dir() / "token"
        if not path.exists():
            return None
        try:
            return dict(json.loads(path.read_text(encoding="utf-8")))
        except ValueError:
            return None

    def _target(self) -> tuple[str, dict[str, str]]:
        info = self.info_file()
        if not info:
            raise CommandError("desktop helper is not running (nobody signed in yet?)")
        return f"http://127.0.0.1:{info['port']}", {"X-Helper-Token": info["token"]}

    async def call(self, name: str, timeout: float = 30, **body: Any) -> Any:
        base, headers = self._target()
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=timeout)) as s, \
                    s.post(f"{base}/action", json={"name": name, **body}, headers=headers) as r:
                if r.status != 200:
                    raise CommandError(f"helper: {r.status} {await r.text()}")
                return (await r.json())["result"]
        except aiohttp.ClientConnectorError:
            raise CommandError("desktop helper is not reachable") from None

    async def info(self) -> dict[str, Any] | None:
        try:
            base, headers = self._target()
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5)) as s, \
                    s.get(f"{base}/info", headers=headers) as r:
                return dict(await r.json()) if r.status == 200 else None
        except Exception:  # noqa: BLE001
            return None


# ------------------------------------------------------------------ app


def publish_helper_settings(cfg: Config) -> None:
    folder = helper_dir()
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "settings.json").write_text(json.dumps({
        "repo_dir": cfg.repo_dir, "helper_port": cfg.helper_port, "screen_fps": cfg.screen_fps,
        "screen_quality": cfg.screen_quality, "screen_max_width": cfg.screen_max_width}),
        encoding="utf-8")


def create_app(cfg: Config | None = None, *, monitor: bool = True) -> web.Application:
    state: dict[str, Any] = {"cfg": cfg or load_config()}
    guard = Guard()
    sessions = SessionLog()
    jobs = Jobs()
    helper = Helper()
    mon = Monitor(lambda: state["cfg"])

    def conf() -> Config:
        return state["cfg"]

    def who(request: web.Request) -> str:
        return str(request.get("who", "?"))

    @web.middleware
    async def security(request: web.Request, handler: Handler) -> web.StreamResponse:
        login = identity(request.headers, request.remote, conf())
        if login is None:
            return web.Response(status=403, text="Not allowed")
        request["who"] = login
        path = request.path
        if path.startswith("/api/") and path not in PUBLIC:
            session = read_token(request.cookies.get(COOKIE), conf())
            if session != login:
                return web.json_response({"error": "locked"}, status=401)
            if request.method != "GET":
                sessions.write(login, f"{request.method} {path}", request.query_string)
        try:
            return await handler(request)
        except web.HTTPException:
            raise
        except (CommandError, ValueError, PermissionError, FileNotFoundError, OSError) as exc:
            return web.json_response({"error": str(exc)}, status=400)

    app = web.Application(middlewares=[security], client_max_size=2 * 1024 * 1024 * 1024)
    r = web.RouteTableDef()

    async def body(request: web.Request) -> dict[str, Any]:
        try:
            return dict(await request.json())
        except (ValueError, TypeError):
            return {}

    def ok(data: Any) -> web.Response:
        return web.json_response(data, dumps=lambda o: json.dumps(o, default=str))

    # ---------------------------------------------------------- login

    @r.get("/api/whoami")
    async def whoami(request: web.Request) -> web.Response:
        session = read_token(request.cookies.get(COOKIE), conf())
        return ok({"login": who(request), "unlocked": session == who(request),
                   "pin_set": bool(conf().pin_hash), "locked_for": guard.locked(),
                   "version": __version__})

    @r.post("/api/login")
    async def login(request: web.Request) -> web.Response:
        data = await body(request)
        if guard.locked():
            return web.json_response({"error": f"Too many tries. Wait {guard.locked() // 60 + 1} min."},
                                     status=429)
        if not guard.check_pin(str(data.get("pin", "")), conf()):
            sessions.write(who(request), "login failed")
            return web.json_response({"error": "Wrong PIN"}, status=401)
        sessions.write(who(request), "login")
        resp = ok({"ok": True})
        resp.set_cookie(COOKIE, make_token(who(request), conf()), max_age=SESSION_HOURS * 3600,
                        httponly=True, secure=request.headers.get("X-Forwarded-Proto") == "https"
                        or request.secure, samesite="Strict")
        return resp

    @r.post("/api/logout")
    async def logout(request: web.Request) -> web.Response:
        resp = ok({"ok": True})
        resp.del_cookie(COOKIE)
        return resp

    # ---------------------------------------------------------- overview

    @r.get("/api/health")
    async def health(request: web.Request) -> web.Response:
        cfg = conf()
        h, core, ts, hinfo = await asyncio.gather(system.health(), jaitraplay.core_health(cfg),
                                                  system.tailscale_status(), helper.info())
        try:
            limit = jaitraplay.session_limit(cfg)
        except OSError:
            limit = None
        return ok({**h, "core": core, "tailscale": ts, "helper": hinfo,
                   "game_running": jaitraplay.game_running(cfg), "session_limit": limit,
                   "alerts": list(mon.recent)[:10], "agent_started": mon.started})

    # ---------------------------------------------------------- processes / services / tasks

    @r.get("/api/processes")
    async def processes(_: web.Request) -> web.Response:
        return ok(await asyncio.get_running_loop().run_in_executor(None, system.processes))

    @r.post("/api/processes/{pid}")
    async def process_action(request: web.Request) -> web.Response:
        data = await body(request)
        pid = int(request.match_info["pid"])
        if data.get("action") == "priority":
            return ok(system.set_priority(pid, str(data.get("level"))))
        return ok(system.kill(pid, bool(data.get("tree"))))

    @r.get("/api/services")
    async def services(_: web.Request) -> web.Response:
        return ok(await system.services())

    @r.post("/api/services")
    async def service_action(request: web.Request) -> web.Response:
        data = await body(request)
        return ok({"result": await system.service_action(str(data["name"]), str(data["action"]))})

    @r.get("/api/tasks")
    async def tasks(_: web.Request) -> web.Response:
        return ok(await system.tasks())

    @r.post("/api/tasks")
    async def task_action(request: web.Request) -> web.Response:
        data = await body(request)
        return ok({"result": await system.task_action(str(data["path"]), str(data["name"]),
                                                      str(data["action"]))})

    # ---------------------------------------------------------- updates / power / events

    @r.post("/api/updates/search")
    async def updates_search(_: web.Request) -> web.Response:
        return ok(jobs.start("Search Windows updates", system.updates_available()))

    @r.post("/api/updates/install")
    async def updates_install(_: web.Request) -> web.Response:
        return ok(jobs.start("Install Windows updates (no restart)", system.updates_install()))

    @r.get("/api/updates/history")
    async def updates_history(_: web.Request) -> web.Response:
        return ok(await system.update_history())

    @r.post("/api/updates/pause")
    async def updates_pause(request: web.Request) -> web.Response:
        data = await body(request)
        return ok({"result": await system.pause_updates(int(data.get("days", 7)))})

    @r.post("/api/power")
    async def power(request: web.Request) -> web.Response:
        data = await body(request)
        action = str(data.get("action"))
        if action == "nosleep":
            return ok({"result": await system.no_sleep()})
        if action == "plan":
            return ok(await system.power_plan())
        return ok({"result": await system.power(action, int(data.get("minutes", 0)))})

    @r.get("/api/events")
    async def events(request: web.Request) -> web.Response:
        return ok(await system.events(int(request.query.get("hours", 24)),
                                      int(request.query.get("level", 3))))

    # ---------------------------------------------------------- security / network / apps / storage

    @r.get("/api/defender")
    async def defender(_: web.Request) -> web.Response:
        status, threats = await asyncio.gather(system.defender(), system.defender_threats(),
                                               return_exceptions=True)
        return ok({"status": status if not isinstance(status, Exception) else str(status),
                   "threats": threats if not isinstance(threats, Exception) else []})

    @r.post("/api/defender")
    async def defender_action(request: web.Request) -> web.Response:
        data = await body(request)
        return ok({"result": await system.defender_action(str(data.get("action")))})

    @r.get("/api/network")
    async def network(_: web.Request) -> web.Response:
        return ok(await system.network())

    @r.post("/api/ping")
    async def ping(request: web.Request) -> web.Response:
        data = await body(request)
        return ok({"result": await system.ping(str(data.get("host", "8.8.8.8")))})

    @r.get("/api/apps")
    async def apps(_: web.Request) -> web.Response:
        return ok(await system.installed_apps())

    @r.post("/api/winget")
    async def winget(request: web.Request) -> web.Response:
        data = await body(request)
        action, pkg = str(data.get("action")), str(data.get("package", ""))
        return ok(jobs.start(f"winget {action} {pkg}".strip(), system.winget(action, pkg)))

    @r.get("/api/storage")
    async def storage(request: web.Request) -> web.Response:
        path = request.query.get("path") or "C:\\"
        rows = await asyncio.get_running_loop().run_in_executor(None, system.folder_sizes, path)
        return ok({"path": path, "rows": rows, "disks": system.disks()})

    @r.post("/api/storage/clean")
    async def storage_clean(_: web.Request) -> web.Response:
        return ok(jobs.start("Clean temp files", system.clean_temp()))

    # ---------------------------------------------------------- files

    @r.get("/api/files")
    async def file_list(request: web.Request) -> web.Response:
        return ok(files.listing(request.query.get("path", "")))

    @r.get("/api/files/download")
    async def file_download(request: web.Request) -> web.StreamResponse:
        path = Path(request.query["path"])
        sessions.write(who(request), "download", str(path))
        if path.is_dir():
            tmp = Path(data_dir()) / "tmp"
            tmp.mkdir(parents=True, exist_ok=True)
            base = tmp / f"{path.name or 'drive'}-{int(time.time())}"
            archive = await asyncio.get_running_loop().run_in_executor(
                None, shutil.make_archive, str(base), "zip", str(path))
            path = Path(archive)
        return web.FileResponse(path, headers={
            "Content-Disposition": f'attachment; filename="{path.name}"'})

    @r.post("/api/files/upload")
    async def file_upload(request: web.Request) -> web.Response:
        folder = request.query["dir"]
        files.check_write(folder, conf())
        reader = await request.multipart()
        saved = []
        while (part := await reader.next()) is not None:
            if not getattr(part, "filename", None):
                continue
            name = Path(part.filename).name  # type: ignore[union-attr]
            target = files.check_write(os.path.join(folder, name), conf())
            with target.open("wb") as handle:
                while chunk := await part.read_chunk(1 << 20):  # type: ignore[union-attr]
                    handle.write(chunk)
            saved.append(str(target))
        return ok({"saved": saved})

    @r.get("/api/files/text")
    async def file_text(request: web.Request) -> web.Response:
        return ok({"text": files.read_text(request.query["path"])})

    @r.post("/api/files/op")
    async def file_op(request: web.Request) -> web.Response:
        data = await body(request)
        op, path = str(data.get("op")), str(data.get("path", ""))
        if op == "save":
            return ok(files.write_text(path, str(data.get("text", "")), conf()))
        if op == "mkdir":
            return ok(files.mkdir(path, conf()))
        if op == "delete":
            return ok(files.delete(path, conf()))
        if op == "rename":
            return ok(files.rename(path, str(data.get("name", "")), conf()))
        raise ValueError("unknown op")

    # ---------------------------------------------------------- terminal

    @r.get("/api/terminal")
    async def terminal(request: web.Request) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(heartbeat=30)
        await ws.prepare(request)
        sessions.write(who(request), "terminal opened")
        cwd = conf().repo_dir if os.path.isdir(conf().repo_dir) else os.getcwd()
        marker = "__JR_CWD__"
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            data = json.loads(msg.data)
            command = str(data.get("cmd", "")).strip()
            if not command:
                continue
            sessions.write(who(request), "terminal", command)
            as_user = data.get("as") == "user"
            script = (f"Set-Location -LiteralPath '{cwd.replace(chr(39), chr(39) * 2)}';"
                      f"try {{ {command} | Out-String -Width 200 }} catch {{ $_ | Out-String }};"
                      f"'{marker}' + (Get-Location).Path")
            try:
                if as_user:
                    out = str(await helper.call("run", timeout=float(data.get("timeout", 300)) + 5,
                                                command=script, timeout_s=data.get("timeout", 300)))
                else:
                    out = await ps(script, timeout=float(data.get("timeout", 300)))
            except CommandError as exc:
                out = f"ERROR: {exc}"
            if marker in out:
                out, _, new_cwd = out.rpartition(marker)
                cwd = new_cwd.strip() or cwd
            await ws.send_json({"out": out.rstrip(), "cwd": cwd})
        sessions.write(who(request), "terminal closed")
        return ws

    # ---------------------------------------------------------- screen (proxy to helper)

    @r.get("/api/screen")
    async def screen(request: web.Request) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=1024 * 1024)
        await ws.prepare(request)
        try:
            base, headers = helper._target()
        except CommandError as exc:
            await ws.send_json({"t": "error", "msg": str(exc)})
            await ws.close()
            return ws
        sessions.write(who(request), "screen view started")
        control_logged = False
        async with aiohttp.ClientSession() as s:
            try:
                upstream = await s.ws_connect(base.replace("http", "ws") + "/screen",
                                              headers=headers, heartbeat=20, max_msg_size=8 << 20)
            except aiohttp.ClientError as exc:
                await ws.send_json({"t": "error", "msg": f"helper: {exc}"})
                await ws.close()
                return ws

            async def down() -> None:
                async for m in upstream:
                    if m.type == WSMsgType.BINARY:
                        await ws.send_bytes(m.data)
                    elif m.type == WSMsgType.TEXT:
                        await ws.send_str(m.data)
                    else:
                        break
                await ws.close()

            pump = asyncio.create_task(down())
            try:
                async for m in ws:
                    if m.type != WSMsgType.TEXT:
                        continue
                    if not control_logged and '"control": true' in m.data.replace('":true', '": true'):
                        sessions.write(who(request), "control mode on")
                        control_logged = True
                    await upstream.send_str(m.data)
            finally:
                pump.cancel()
                await upstream.close()
        sessions.write(who(request), "screen view ended")
        return ws

    @r.post("/api/desktop")
    async def desktop(request: web.Request) -> web.Response:
        data = await body(request)
        name = str(data.pop("name", ""))
        if name not in ("lock", "monitor", "message", "volume", "combo"):
            raise ValueError("unknown desktop action")
        return ok({"result": await helper.call(name, **data)})

    # ---------------------------------------------------------- JaitraPlay + Ollama

    @r.get("/api/jp")
    async def jp(_: web.Request) -> web.Response:
        cfg = conf()

        async def safe(coro: Awaitable[Any]) -> Any:
            try:
                return await coro
            except Exception as exc:  # noqa: BLE001
                return {"error": str(exc)[:200]}

        core, snap, learn, model = await asyncio.gather(
            jaitraplay.core_health(cfg), safe(jaitraplay.core_snapshot(cfg)),
            safe(jaitraplay.learning(cfg)), safe(jaitraplay.ai_model(cfg)))
        try:
            limit = jaitraplay.session_limit(cfg)
        except OSError:
            limit = None
        return ok({"core": core, "snapshot": snap, "learning": learn, "ai_model": model,
                   "session_limit": limit, "game_running": jaitraplay.game_running(cfg)})

    @r.post("/api/jp")
    async def jp_action(request: web.Request) -> web.Response:
        cfg = conf()
        data = await body(request)
        action = str(data.get("action"))
        result: Any
        if action == "restart_core":
            result = await jaitraplay.restart_core()
        elif action == "close_game":
            result = jaitraplay.close_game(cfg)
        elif action == "start_game":
            result = await helper.call("start_game")
        elif action == "restart_game":
            jaitraplay.close_game(cfg)
            await asyncio.sleep(2)
            result = await helper.call("start_game")
        elif action == "set_model":
            result = await jaitraplay.set_ai_model(cfg, str(data.get("model")))
        elif action == "set_limit":
            minutes = data.get("minutes")
            result = jaitraplay.set_session_limit(cfg, int(minutes) if minutes else None)
        elif action == "backup":
            target = str(Path(cfg.repo_dir).parent / "JaitraPlay-backups")
            result = await helper.call("backup", timeout=600, target=target)
        elif action == "restart_ollama":
            result = await helper.call("restart_ollama")
        else:
            raise ValueError("unknown action")
        return ok({"result": result})

    @r.get("/api/jp/logs")
    async def jp_logs(_: web.Request) -> web.Response:
        return ok(await helper.call("logs"))

    @r.get("/api/jp/log")
    async def jp_log(request: web.Request) -> web.Response:
        return ok({"text": await helper.call("log", file=request.query["file"])})

    @r.get("/api/ollama")
    async def ollama(_: web.Request) -> web.Response:
        return ok(await jaitraplay.ollama_models(conf()))

    @r.post("/api/ollama")
    async def ollama_action(request: web.Request) -> web.Response:
        data = await body(request)
        action, model = str(data.get("action")), str(data.get("model", ""))
        if action == "pull":
            return ok(jobs.start(f"Pull {model}", jaitraplay.ollama_pull(conf(), model)))
        if action == "delete":
            return ok(await jaitraplay.ollama_delete(conf(), model))
        if action == "unload":
            return ok(await jaitraplay.ollama_unload(conf()))
        raise ValueError("unknown action")

    # ---------------------------------------------------------- settings, keys, alerts, sessions

    @r.get("/api/ssh")
    async def ssh_list(_: web.Request) -> web.Response:
        return ok(sshkeys.list_keys())

    @r.post("/api/ssh")
    async def ssh_change(request: web.Request) -> web.Response:
        data = await body(request)
        if "remove" in data:
            return ok(sshkeys.remove_key(int(data["remove"])))
        return ok(sshkeys.add_key(str(data.get("key", ""))))

    @r.get("/api/alerts")
    async def alerts(_: web.Request) -> web.Response:
        s = conf().smtp
        return ok({"recent": list(mon.recent), "smtp": {"host": s.host, "port": s.port, "user": s.user,
                                                        "to": s.to, "enabled": s.enabled,
                                                        "password_set": bool(s.password)},
                   "thresholds": conf().alerts})

    @r.post("/api/alerts")
    async def alerts_save(request: web.Request) -> web.Response:
        data = await body(request)
        cfg = conf()
        smtp = data.get("smtp") or {}
        for key in ("host", "user", "to"):
            if key in smtp:
                setattr(cfg.smtp, key, str(smtp[key]).strip())
        if "port" in smtp:
            cfg.smtp.port = int(smtp["port"])
        if "enabled" in smtp:
            cfg.smtp.enabled = bool(smtp["enabled"])
        if smtp.get("password"):
            cfg.smtp.password = protect(str(smtp["password"]).replace(" ", ""))
        for key, value in (data.get("thresholds") or {}).items():
            if key in cfg.alerts:
                cfg.alerts[key] = type(cfg.alerts[key])(value)
        save_config(cfg)
        return ok({"saved": True})

    @r.post("/api/alerts/test")
    async def alerts_test(_: web.Request) -> web.Response:
        await asyncio.get_running_loop().run_in_executor(
            None, send_mail, conf(), "Test email", "Remote alerts are working.")
        return ok({"result": "sent"})

    @r.get("/api/sessions")
    async def session_log(_: web.Request) -> web.Response:
        return ok(sessions.tail(300))

    @r.post("/api/settings")
    async def settings(request: web.Request) -> web.Response:
        data = await body(request)
        cfg = conf()
        if "new_pin" in data:
            if not guard.check_pin(str(data.get("old_pin", "")), cfg):
                raise PermissionError("current PIN is wrong")
            if not valid_pin(str(data["new_pin"])):
                raise ValueError("PIN must be 6-12 digits")
            cfg.pin_hash = hash_pin(str(data["new_pin"]))
        if "allowed_logins" in data:
            logins = [x.strip().lower() for x in data["allowed_logins"] if str(x).strip()]
            if not logins:
                raise ValueError("keep at least one login")
            cfg.allowed_logins = logins
        for key in ("screen_fps", "screen_quality", "screen_max_width"):
            if key in data:
                setattr(cfg, key, int(data[key]))
        save_config(cfg)
        publish_helper_settings(cfg)
        return ok({"saved": True, "allowed_logins": cfg.allowed_logins})

    @r.get("/api/settings")
    async def settings_get(_: web.Request) -> web.Response:
        cfg = conf()
        return ok({"allowed_logins": cfg.allowed_logins, "repo_dir": cfg.repo_dir,
                   "screen_fps": cfg.screen_fps, "screen_quality": cfg.screen_quality,
                   "screen_max_width": cfg.screen_max_width, "version": __version__,
                   "data_dir": str(data_dir())})

    @r.post("/api/selfupdate")
    async def selfupdate(_: web.Request) -> web.Response:
        return ok(jobs.start("Update JaitraPlay + Remote from GitHub", self_update(conf())))

    @r.post("/api/agent/restart")
    async def agent_restart(_: web.Request) -> web.Response:
        asyncio.get_running_loop().call_later(1.0, os._exit, 3)
        return ok({"result": "agent restarting (back in ~1 minute)"})

    @r.get("/api/jobs")
    async def jobs_list(_: web.Request) -> web.Response:
        return ok(sorted(jobs.items.values(), key=lambda j: j["started"], reverse=True))

    @r.get("/api/jobs/{job_id}")
    async def job_get(request: web.Request) -> web.Response:
        job = jobs.items.get(request.match_info["job_id"])
        if not job:
            raise web.HTTPNotFound()
        return ok(job)

    # ---------------------------------------------------------- static + client download

    @r.get("/download/client")
    async def client(_: web.Request) -> web.StreamResponse:
        path = data_dir() / "client" / "JaitraPlay-Remote-win64.zip"
        if not path.exists():
            raise web.HTTPNotFound(text="Windows client not built on this PC yet")
        return web.FileResponse(path, headers={
            "Content-Disposition": 'attachment; filename="JaitraPlay-Remote-win64.zip"'})

    @r.get("/")
    async def index(_: web.Request) -> web.StreamResponse:
        return web.FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})

    app.add_routes(r)
    if WEB_DIR.exists():
        app.router.add_static("/static/", WEB_DIR, append_version=False)

    async def on_start(_: web.Application) -> None:
        try:
            publish_helper_settings(conf())
        except OSError:
            log.exception("could not publish helper settings")
        if monitor:
            app["monitor_task"] = asyncio.get_running_loop().create_task(mon.run())

    async def on_stop(_: web.Application) -> None:
        task = app.get("monitor_task")
        if task:
            task.cancel()

    app.on_startup.append(on_start)
    app.on_cleanup.append(on_stop)
    app["monitor"] = mon
    app["jobs"] = jobs
    return app


async def self_update(cfg: Config) -> str:
    """git pull the repo, then copy the remote app into ProgramData and restart the agent."""
    git = shutil.which("git") or r"C:\Program Files\Git\cmd\git.exe"
    repo = cfg.repo_dir
    code, out, err = await run([git, "-c", f"safe.directory={repo.replace(chr(92), '/')}", "-C", repo,
                                "pull", "--ff-only"], timeout=600)
    report = (out + err).strip()
    if code != 0:
        raise CommandError("git pull failed: " + report[-1500:])
    source = Path(repo) / "apps" / "remote"
    target = data_dir() / "app"
    if source.exists():
        staging = data_dir() / "app.new"
        if staging.exists():
            shutil.rmtree(staging)
        shutil.copytree(source, staging, ignore=shutil.ignore_patterns("__pycache__", "tests"))
        backup = data_dir() / "app.old"
        if backup.exists():
            shutil.rmtree(backup)
        if target.exists():
            target.rename(backup)
        staging.rename(target)
    asyncio.get_running_loop().call_later(3.0, os._exit, 3)
    return report[-1500:] + "\nRemote app updated; agent restarting. JaitraPlay changes apply on next start."


def setup_logging() -> None:
    folder = log_dir()
    folder.mkdir(parents=True, exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(folder / "agent.log", maxBytes=2_000_000,
                                                   backupCount=3, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[handler])


def main() -> None:
    setup_logging()
    cfg = load_config()
    log.info("JaitraPlay Remote agent %s starting on 127.0.0.1:%s", __version__, cfg.listen_port)
    web.run_app(create_app(cfg), host="127.0.0.1", port=cfg.listen_port, print=None,
                access_log=None, handle_signals=os.name != "nt")


if __name__ == "__main__":
    sys.exit(main())
