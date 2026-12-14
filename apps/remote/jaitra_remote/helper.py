"""Desktop helper: runs hidden in the signed-in user's session (started at logon).

It does the few things a SYSTEM service cannot: capture the screen, send mouse/keyboard input,
control volume, lock the screen, start JaitraPlay and read the user's own app logs. It listens on
127.0.0.1 only and accepts only the Guardian agent (shared random token in a private folder).
Capture runs only while a viewer is connected.
"""

from __future__ import annotations

import asyncio
import ctypes
import io
import json
import logging
import os
import secrets
import subprocess
import sys
import threading
import time
import zipfile
from pathlib import Path
from typing import Any

from aiohttp import WSMsgType, web

from .config import helper_dir
from .keymap import vk_for

IS_WINDOWS = os.name == "nt"
log = logging.getLogger("jaitra_remote.helper")

# ------------------------------------------------------------------ Win32 input

if IS_WINDOWS:
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    ULONG_PTR = ctypes.c_size_t

    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                    ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]

    class _U(ctypes.Union):
        _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("pad", ctypes.c_byte * 32)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("u", _U)]

    class LASTINPUTINFO(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]

    class POINT(ctypes.Structure):
        _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]

    user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]

MOUSE_MOVE, MOUSE_ABS, MOUSE_VDESK = 0x0001, 0x8000, 0x4000
BTN = {0: (0x0002, 0x0004), 1: (0x0020, 0x0040), 2: (0x0008, 0x0010)}  # left, middle, right
WHEEL, HWHEEL = 0x0800, 0x1000
KEYUP, UNICODE, EXTENDED = 0x0002, 0x0004, 0x0001
EXTENDED_VKS = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B, 0x5C, 0x6F, 0x90}


def _send(inputs: list[Any]) -> None:
    if not IS_WINDOWS or not inputs:
        return
    arr = (INPUT * len(inputs))(*inputs)
    user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def _mouse(flags: int, dx: int = 0, dy: int = 0, data: int = 0) -> Any:
    return INPUT(type=0, u=_U(mi=MOUSEINPUT(dx, dy, data & 0xFFFFFFFF, flags, 0, 0)))


def _key(vk: int, up: bool) -> Any:
    flags = (KEYUP if up else 0) | (EXTENDED if vk in EXTENDED_VKS else 0)
    return INPUT(type=1, u=_U(ki=KEYBDINPUT(vk, 0, flags, 0, 0)))


def _char(ch: int, up: bool) -> Any:
    return INPUT(type=1, u=_U(ki=KEYBDINPUT(0, ch, UNICODE | (KEYUP if up else 0), 0, 0)))


def screen_rect(monitor: int = 1) -> tuple[int, int, int, int]:
    import mss

    with mss.mss() as sct:
        m = sct.monitors[monitor if monitor < len(sct.monitors) else 1]
        return m["left"], m["top"], m["width"], m["height"]


def handle_input(msg: dict[str, Any], rect: tuple[int, int, int, int]) -> None:
    """Apply one input event. Coordinates arrive normalised 0..1 for the streamed monitor."""
    kind = msg.get("t")
    if kind in ("move", "down", "up", "click", "dbl"):
        left, top, width, height = rect
        vw = user32.GetSystemMetrics(78) or width  # SM_CXVIRTUALSCREEN
        vh = user32.GetSystemMetrics(79) or height
        vx, vy = user32.GetSystemMetrics(76), user32.GetSystemMetrics(77)
        px = left + float(msg.get("x", 0)) * width
        py = top + float(msg.get("y", 0)) * height
        ax = int((px - vx) * 65535 / max(1, vw - 1))
        ay = int((py - vy) * 65535 / max(1, vh - 1))
        events = [_mouse(MOUSE_MOVE | MOUSE_ABS | MOUSE_VDESK, ax, ay)]
        down, up = BTN.get(int(msg.get("b", 0)), BTN[0])
        if kind == "down":
            events.append(_mouse(down))
        elif kind == "up":
            events.append(_mouse(up))
        elif kind == "click":
            events += [_mouse(down), _mouse(up)]
        elif kind == "dbl":
            events += [_mouse(down), _mouse(up), _mouse(down), _mouse(up)]
        _send(events)
    elif kind == "wheel":
        dy = int(msg.get("dy", 0))
        dx = int(msg.get("dx", 0))
        events = []
        if dy:
            events.append(_mouse(WHEEL, data=-dy))
        if dx:
            events.append(_mouse(HWHEEL, data=dx))
        _send(events)
    elif kind in ("kd", "ku"):
        vk = vk_for(str(msg.get("code", "")), str(msg.get("key", "")))
        if vk:
            _send([_key(vk, kind == "ku")])
    elif kind == "text":
        events = []
        for ch in str(msg.get("text", ""))[:2000]:
            code = ord(ch)
            if code == 10:
                events += [_key(0x0D, False), _key(0x0D, True)]
            else:
                events += [_char(code, False), _char(code, True)]
        _send(events)
    elif kind == "combo":
        vks = [vk_for(c, "") for c in msg.get("keys", [])]
        vks = [v for v in vks if v]
        _send([_key(v, False) for v in vks] + [_key(v, True) for v in reversed(vks)])


def idle_seconds() -> float:
    if not IS_WINDOWS:
        return 0.0
    info = LASTINPUTINFO(cbSize=ctypes.sizeof(LASTINPUTINFO))
    user32.GetLastInputInfo(ctypes.byref(info))
    return (ctypes.windll.kernel32.GetTickCount() - info.dwTime) / 1000.0


def cursor_pos() -> tuple[int, int]:
    if not IS_WINDOWS:
        return (0, 0)
    pt = POINT()
    user32.GetCursorPos(ctypes.byref(pt))
    return pt.x, pt.y


# ------------------------------------------------------------------ screen


class Capturer:
    def __init__(self, monitor: int = 1) -> None:
        self.monitor = monitor

    def grab(self, max_width: int, quality: int) -> bytes:
        import mss
        from PIL import Image, ImageDraw

        with mss.mss() as sct:
            mon = sct.monitors[self.monitor if self.monitor < len(sct.monitors) else 1]
            shot = sct.grab(mon)
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        cx, cy = cursor_pos()
        rx, ry = cx - mon["left"], cy - mon["top"]
        if 0 <= rx < mon["width"] and 0 <= ry < mon["height"]:
            d = ImageDraw.Draw(img)
            d.polygon([(rx, ry), (rx, ry + 18), (rx + 5, ry + 14), (rx + 12, ry + 13)],
                      fill=(255, 255, 255), outline=(0, 0, 0))
        if img.width > max_width:
            img = img.resize((max_width, int(img.height * max_width / img.width)), Image.BILINEAR)
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality)
        return buf.getvalue()


# ------------------------------------------------------------------ desktop actions


def lock_screen() -> None:
    if IS_WINDOWS:
        user32.LockWorkStation()


def monitor_power(on: bool) -> None:
    if not IS_WINDOWS:
        return
    if on:
        _send([_mouse(MOUSE_MOVE, 1, 0), _mouse(MOUSE_MOVE, -1, 0)])
    else:
        user32.PostMessageW(0xFFFF, 0x0112, 0xF170, 2)


def show_message(text: str, seconds: int = 30) -> None:
    if not IS_WINDOWS:
        return

    def worker() -> None:
        # MessageBoxTimeoutW is undocumented but present since XP; falls back to MessageBoxW.
        flags = 0x00040000 | 0x00001000 | 0x40  # topmost, system modal, info icon
        try:
            user32.MessageBoxTimeoutW(None, text[:500], "Message", flags, 0, seconds * 1000)
        except AttributeError:
            user32.MessageBoxW(None, text[:500], "Message", flags)

    threading.Thread(target=worker, daemon=True).start()


def volume(level: float | None = None, mute: bool | None = None) -> dict[str, Any]:
    try:
        from comtypes import CoInitialize
        from pycaw.pycaw import AudioUtilities

        CoInitialize()
        endpoint = AudioUtilities.GetSpeakers().EndpointVolume
        if level is not None:
            endpoint.SetMasterVolumeLevelScalar(max(0.0, min(1.0, float(level))), None)
        if mute is not None:
            endpoint.SetMute(1 if mute else 0, None)
        return {"level": round(endpoint.GetMasterVolumeLevelScalar(), 2),
                "muted": bool(endpoint.GetMute())}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)[:200]}


def detached(args: list[str], cwd: str | None = None) -> None:
    flags = 0x08000000 | 0x00000008 if IS_WINDOWS else 0  # no window, detached
    subprocess.Popen(args, cwd=cwd, creationflags=flags, close_fds=True,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def app_data() -> Path:
    return Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "JaitraPlay"


def start_game(repo: str) -> str:
    script = Path(repo) / "deploy" / "windows" / "start-jaitraplay.ps1"
    detached(["powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass",
              "-File", str(script)], cwd=repo)
    return "JaitraPlay starting"


def restart_ollama() -> str:
    subprocess.run(["taskkill", "/F", "/IM", "ollama app.exe"], capture_output=True,
                   creationflags=0x08000000)
    subprocess.run(["taskkill", "/F", "/IM", "ollama.exe"], capture_output=True,
                   creationflags=0x08000000)
    exe = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama app.exe"
    if exe.exists():
        detached([str(exe)])
        return "Ollama restarting"
    detached(["ollama", "serve"])
    return "Ollama started with 'ollama serve'"


def list_logs() -> list[dict[str, Any]]:
    base = app_data() / "logs"
    if not base.exists():
        return []
    rows = []
    for path in base.rglob("*"):
        if path.is_file():
            st = path.stat()
            rows.append({"name": str(path.relative_to(base)), "size": st.st_size, "mtime": st.st_mtime})
    rows.sort(key=lambda r: r["mtime"], reverse=True)
    return rows[:300]


def read_log(name: str, lines: int = 400) -> str:
    base = (app_data() / "logs").resolve()
    path = (base / name).resolve()
    if base not in path.parents:
        raise PermissionError("outside logs")
    data = path.read_bytes()[-512 * 1024:]
    return "\n".join(data.decode("utf-8", "replace").splitlines()[-lines:])


def backup_state(target_root: str) -> str:
    """Copy (read-only) JaitraPlay state into a dated zip outside the repo."""
    state = app_data() / "state"
    target = Path(target_root)
    target.mkdir(parents=True, exist_ok=True)
    out = target / f"jaitraplay-state-{time.strftime('%Y%m%d-%H%M%S')}.zip"
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in state.rglob("*"):
            if path.is_file():
                try:
                    zf.write(path, path.relative_to(state.parent))
                    count += 1
                except OSError:
                    continue
    return f"Saved {count} files to {out}"


async def run_user(command: str, timeout: float = 120) -> str:
    from .shell import ps

    return await ps(command, timeout=timeout)


# ------------------------------------------------------------------ server


def token_path() -> Path:
    return helper_dir() / "token"


DEFAULTS = {"repo_dir": r"C:\Guru\Learning\JaitraPlay", "helper_port": 8789, "screen_fps": 6,
            "screen_quality": 60, "screen_max_width": 1600}


def settings() -> dict[str, Any]:
    """The helper cannot read the agent's private config; the agent publishes what it needs here."""
    path = helper_dir() / "settings.json"
    data = dict(DEFAULTS)
    if path.exists():
        try:
            data.update(json.loads(path.read_text(encoding="utf-8")))
        except ValueError:
            pass
    return data


def make_app(token: str) -> web.Application:
    cfg = settings()

    @web.middleware
    async def guard(request: web.Request, handler: Any) -> web.StreamResponse:
        if request.remote not in ("127.0.0.1", "::1") or \
                not secrets.compare_digest(request.headers.get("X-Helper-Token", ""), token):
            raise web.HTTPForbidden()
        return await handler(request)

    app = web.Application(middlewares=[guard], client_max_size=4 * 1024 * 1024)
    routes = web.RouteTableDef()

    @routes.get("/info")
    async def info(_: web.Request) -> web.Response:
        try:
            rect = screen_rect()
        except Exception:  # noqa: BLE001
            rect = (0, 0, 0, 0)
        return web.json_response({"user": os.environ.get("USERNAME"), "idle_s": idle_seconds(),
                                  "screen": rect, "pid": os.getpid()})

    @routes.get("/screen")
    async def screen(request: web.Request) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=1024 * 1024)
        await ws.prepare(request)
        opts = {"fps": cfg["screen_fps"], "q": cfg["screen_quality"], "w": cfg["screen_max_width"],
                    "control": False, "monitor": 1}
        cap = Capturer()
        rect = screen_rect()

        async def pump() -> None:
            loop = asyncio.get_running_loop()
            while not ws.closed:
                start = time.perf_counter()
                cap.monitor = int(opts["monitor"])
                try:
                    frame = await loop.run_in_executor(None, cap.grab, int(opts["w"]), int(opts["q"]))
                    await ws.send_bytes(frame)
                except Exception as exc:  # noqa: BLE001 - locked screen, UAC desktop, etc.
                    await ws.send_json({"t": "error", "msg": str(exc)[:200]})
                    await asyncio.sleep(2)
                delay = 1.0 / max(1, min(int(opts["fps"]), 20)) - (time.perf_counter() - start)
                await asyncio.sleep(max(0.01, delay))

        task = asyncio.create_task(pump())
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    continue
                data = json.loads(msg.data)
                if data.get("t") == "settings":
                    for key in ("fps", "q", "w", "control", "monitor"):
                        if key in data:
                            opts[key] = data[key]
                    rect = screen_rect(int(opts["monitor"]))
                elif opts["control"]:
                    handle_input(data, rect)
        finally:
            task.cancel()
        return ws

    @routes.post("/action")
    async def action(request: web.Request) -> web.Response:
        body = await request.json()
        name = body.get("name")
        loop = asyncio.get_running_loop()
        result: Any
        if name == "lock":
            lock_screen()
            result = "Screen locked"
        elif name == "monitor":
            monitor_power(bool(body.get("on")))
            result = "Monitor " + ("on" if body.get("on") else "off")
        elif name == "message":
            show_message(str(body.get("text", "")), int(body.get("seconds", 30)))
            result = "Message shown"
        elif name == "volume":
            result = await loop.run_in_executor(None, volume, body.get("level"), body.get("mute"))
        elif name == "start_game":
            result = start_game(str(cfg["repo_dir"]))
        elif name == "restart_ollama":
            result = restart_ollama()
        elif name == "logs":
            result = list_logs()
        elif name == "log":
            result = await loop.run_in_executor(None, read_log, str(body.get("file", "")))
        elif name == "backup":
            result = await loop.run_in_executor(None, backup_state, str(body.get("target")))
        elif name == "run":
            result = await run_user(str(body.get("command", "")), float(body.get("timeout_s", 120)))
        elif name == "combo":
            handle_input({"t": "combo", "keys": body.get("keys", [])}, (0, 0, 0, 0))
            result = "sent"
        else:
            raise web.HTTPBadRequest(text="unknown action")
        return web.json_response({"result": result})

    app.add_routes(routes)
    return app


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if IS_WINDOWS:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except (AttributeError, OSError):
            ctypes.windll.user32.SetProcessDPIAware()
    cfg = settings()
    folder = helper_dir()
    folder.mkdir(parents=True, exist_ok=True)
    token = secrets.token_hex(32)
    token_path().write_text(json.dumps({"token": token, "port": cfg["helper_port"], "pid": os.getpid(),
                                        "user": os.environ.get("USERNAME")}), encoding="utf-8")
    web.run_app(make_app(token), host="127.0.0.1", port=int(cfg["helper_port"]), print=None,
                handle_signals=not IS_WINDOWS)


if __name__ == "__main__":
    sys.exit(main())
