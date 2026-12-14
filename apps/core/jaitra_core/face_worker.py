"""Keep CUDA and its native libraries out of the always-on process."""

import logging
import os
import threading
import time
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool

import psutil

from jaitra_core.faces import MODEL, FaceEngine
from jaitra_core.paths import data_root

_engine: FaceEngine
RETRY_SECONDS = 5


class FaceUnavailable(RuntimeError):
    """A safe reason code for the recognition API."""


def _start() -> int:
    global _engine
    try:
        psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
    except psutil.Error:
        logging.warning("Could not lower face worker priority", exc_info=True)
    _engine = FaceEngine(data_root())
    _engine.managed = True
    _engine.start()
    return os.getpid() if _engine.session is not None else 0


def _embed(crops: list[str]) -> tuple[list[list[float]], str]:
    return _engine.embed(crops)


class FaceWorker:
    def __init__(self) -> None:
        self.pool: ProcessPoolExecutor | None = None
        self.process: psutil.Process | None = None
        self.lock = threading.RLock()
        self.retry_at = 0.0
        self.reason = "FACE_ENGINE_UNAVAILABLE"

    def start(self) -> None:
        with self.lock:
            if self.pool or time.monotonic() < self.retry_at:
                return
            try:
                available = (data_root() / MODEL).is_file()
            except OSError:
                available = False
                self.reason = "FACE_MODEL_UNREADABLE"
                logging.warning("Could not access the ArcFace model", exc_info=True)
            else:
                self.reason = "FACE_MODEL_MISSING"
            if not available:
                self.retry_at = time.monotonic() + RETRY_SECONDS
                return
            self.reason = "FACE_MODEL_LOAD_FAILED"
            try:
                self.pool = ProcessPoolExecutor(max_workers=1)
                pid = self.pool.submit(_start).result()
                if pid:
                    self.process = psutil.Process(pid)
                    self.process.cpu_percent()
                    return
            except (RuntimeError, OSError, psutil.Error):
                logging.exception("Face worker unavailable")
            self.close()
            self.retry_at = time.monotonic() + RETRY_SECONDS

    def close(self) -> None:
        with self.lock:
            self.process = None
            if self.pool:
                self.pool.shutdown()
                self.pool = None

    def embed(self, crops: list[str]) -> tuple[list[list[float]], str]:
        with self.lock:
            self.start()
            if not self.pool:
                raise FaceUnavailable(self.reason)
            try:
                return self.pool.submit(_embed, crops).result()
            except BrokenProcessPool as exc:
                logging.exception("Face worker stopped during inference")
                self.close()
                self.reason = "FACE_WORKER_STOPPED"
                self.retry_at = time.monotonic() + RETRY_SECONDS
                raise FaceUnavailable(self.reason) from exc
