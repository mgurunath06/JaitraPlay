"""Keep CUDA and its native libraries out of the always-on process."""

import logging
import os
import threading
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool

import psutil

from jaitra_core.faces import MODEL, FaceEngine
from jaitra_core.paths import data_root

_engine: FaceEngine


def _start() -> int:
    global _engine
    psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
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

    def start(self) -> None:
        with self.lock:
            if self.pool or not (data_root() / MODEL).is_file():
                return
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

    def close(self) -> None:
        with self.lock:
            self.process = None
            if self.pool:
                self.pool.shutdown()
                self.pool = None

    def embed(self, crops: list[str]) -> tuple[list[list[float]], str]:
        with self.lock:
            if not self.pool:
                raise RuntimeError("FACE_ENGINE_UNAVAILABLE")
            try:
                return self.pool.submit(_embed, crops).result()
            except BrokenProcessPool:
                self.close()
                raise
