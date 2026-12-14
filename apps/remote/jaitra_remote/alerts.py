"""Background monitor: watchdog for JaitraPlay core, alerts by email, daily summary."""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
import time
from collections import deque
from email.message import EmailMessage
from typing import Any

from . import jaitraplay, system
from .config import Config, unprotect

log = logging.getLogger("jaitra_remote.alerts")
RATE_SECONDS = 3600
WATCHDOG_MAX_PER_HOUR = 3


def send_mail(cfg: Config, subject: str, body: str) -> None:
    s = cfg.smtp
    if not (s.user and s.password and s.to):
        raise RuntimeError("email is not set up (Settings → Alerts)")
    msg = EmailMessage()
    msg["From"] = s.user
    msg["To"] = s.to
    msg["Subject"] = f"[JaitraPC] {subject}"
    msg.set_content(body)
    with smtplib.SMTP(s.host, int(s.port), timeout=30) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(s.user, unprotect(s.password))
        smtp.send_message(msg)


class Monitor:
    def __init__(self, cfg_getter: Any) -> None:
        self.cfg_getter = cfg_getter
        self.recent: deque[dict[str, Any]] = deque(maxlen=200)
        self.last_sent: dict[str, float] = {}
        self.core_down_since: float | None = None
        self.restarts: deque[float] = deque()
        self.summary_day = ""
        self.started = time.time()
        self.last_status: dict[str, Any] = {}

    # ---------------------------------------------------------- alert plumbing

    def should_send(self, key: str, now: float | None = None) -> bool:
        now = now or time.time()
        last = self.last_sent.get(key, 0)
        if now - last < RATE_SECONDS:
            return False
        self.last_sent[key] = now
        return True

    async def raise_alert(self, key: str, subject: str, body: str = "") -> None:
        entry = {"t": time.time(), "key": key, "subject": subject, "body": body}
        self.recent.appendleft(entry)
        log.warning("ALERT %s: %s", key, subject)
        cfg = self.cfg_getter()
        if cfg.smtp.enabled and self.should_send(key):
            try:
                await asyncio.get_running_loop().run_in_executor(
                    None, send_mail, cfg, subject, body or subject)
            except Exception as exc:  # noqa: BLE001
                log.error("email failed: %s", exc)
                self.recent.appendleft({"t": time.time(), "key": "email", "subject": f"Email failed: {exc}",
                                        "body": ""})

    # ---------------------------------------------------------- checks

    def can_restart(self, now: float) -> bool:
        while self.restarts and now - self.restarts[0] > 3600:
            self.restarts.popleft()
        return len(self.restarts) < WATCHDOG_MAX_PER_HOUR

    async def check(self) -> dict[str, Any]:
        cfg = self.cfg_getter()
        now = time.time()
        health = await system.health()
        core = await jaitraplay.core_health(cfg)
        status: dict[str, Any] = {"time": now, "core_up": core.get("up"), "health": health}

        # core watchdog (only when someone is signed in, since core runs in the user's session)
        if core.get("up"):
            self.core_down_since = None
        else:
            self.core_down_since = self.core_down_since or now
            down_for = now - self.core_down_since
            if down_for > 120 and health.get("users") and cfg.alerts.get("watchdog", True):
                if self.can_restart(now):
                    self.restarts.append(now)
                    try:
                        await jaitraplay.restart_core()
                        self.recent.appendleft({"t": now, "key": "watchdog",
                                                "subject": "Core was down; restarted it", "body": ""})
                    except Exception as exc:  # noqa: BLE001
                        await self.raise_alert("core", "JaitraPlay core down; restart failed", str(exc))
                else:
                    await self.raise_alert("core", "JaitraPlay core keeps failing",
                                           f"Down for {int(down_for / 60)} min after "
                                           f"{WATCHDOG_MAX_PER_HOUR} restarts this hour.")

        # Ollama
        try:
            await jaitraplay.ollama_models(cfg)
            status["ollama_up"] = True
        except Exception:  # noqa: BLE001
            status["ollama_up"] = False
            if health.get("users"):
                await self.raise_alert("ollama", "Ollama (local AI) is not responding")

        # disks, GPU, reboot
        limit = float(cfg.alerts.get("disk_free_pct", 10))
        for d in health.get("disks", []):
            if d["pct_free"] < limit:
                await self.raise_alert(f"disk-{d['mount']}", f"Low disk space on {d['mount']}",
                                       f"{d['pct_free']}% free")
        gpu = health.get("gpu") or {}
        if gpu.get("temp") and gpu["temp"] >= float(cfg.alerts.get("gpu_temp_c", 85)):
            await self.raise_alert("gpu-temp", f"GPU is hot: {gpu['temp']} °C")
        if health.get("pending_reboot"):
            await self.raise_alert("reboot", "Windows has a restart pending",
                                   "Use Power → Restart at a good time, or it happens 02:00-04:00.")

        # daily summary
        hour = int(cfg.alerts.get("daily_summary_hour", 20))
        day = time.strftime("%Y-%m-%d")
        if time.localtime().tm_hour >= hour and self.summary_day != day:
            self.summary_day = day
            if cfg.smtp.enabled:
                await self.send_summary(status)

        self.last_status = status
        return status

    async def send_summary(self, status: dict[str, Any]) -> None:
        cfg = self.cfg_getter()
        h = status["health"]
        gpu = h.get("gpu") or {}
        lines = [
            f"Uptime: {h['uptime_s'] // 3600} h",
            f"CPU {h['cpu_pct']}%  RAM {h['mem_pct']}%",
            f"GPU {gpu.get('util')}%  {gpu.get('temp')} °C" if gpu else "GPU: n/a",
            "Disks: " + ", ".join(f"{d['mount']} {d['pct_free']}% free" for d in h["disks"]),
            f"JaitraPlay core: {'up' if status.get('core_up') else 'DOWN'}",
            f"Ollama: {'up' if status.get('ollama_up') else 'DOWN'}",
            f"Pending restart: {h['pending_reboot']}",
            "", "Alerts today:",
        ]
        start = time.mktime(time.strptime(time.strftime("%Y-%m-%d"), "%Y-%m-%d"))
        lines += [f"- {time.strftime('%H:%M', time.localtime(a['t']))} {a['subject']}"
                  for a in self.recent if a["t"] >= start] or ["- none"]
        try:
            await asyncio.get_running_loop().run_in_executor(
                None, send_mail, cfg, "Daily summary", "\n".join(lines))
        except Exception as exc:  # noqa: BLE001
            log.error("summary email failed: %s", exc)

    async def run(self) -> None:
        await asyncio.sleep(20)
        await self.raise_alert("boot", "Remote agent started (PC booted or agent restarted)")
        while True:
            try:
                await self.check()
            except Exception:  # noqa: BLE001
                log.exception("monitor check failed")
            await asyncio.sleep(60)
