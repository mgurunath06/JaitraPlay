import threading
import time
from collections.abc import Callable


class IdleManager:
    """One timer per active period, even when camera frames arrive continuously."""

    def __init__(self, seconds: int, load: Callable[[], None], unload: Callable[[], None]):
        self.seconds = seconds
        self.load = load
        self.unload = unload
        self.lock = threading.Lock()
        self.timer: threading.Timer | None = None
        self.deadline = 0.0

    def touch(self) -> None:
        with self.lock:
            if self.timer is None:
                self.load()
                self._arm(self.seconds)
            self.deadline = time.monotonic() + self.seconds

    def _arm(self, delay: float) -> None:
        self.timer = threading.Timer(delay, self._expire)
        self.timer.daemon = True
        self.timer.start()

    def _expire(self) -> None:
        with self.lock:
            if threading.current_thread() is not self.timer:
                return
            remaining = self.deadline - time.monotonic()
            if remaining > 0:
                self._arm(remaining)
            else:
                self.timer = None
                self.unload()

    def stop(self) -> None:
        with self.lock:
            if self.timer:
                self.timer.cancel()
                self.timer = None
                self.unload()
