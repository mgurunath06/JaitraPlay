from __future__ import annotations

import logging
import os
import threading
from pathlib import Path

import uvicorn
import win32api
import win32event

from jaitra_core.api.app import create_app
from jaitra_core.config import load_config
from jaitra_core.observability import configure_logging
from jaitra_core.paths import migrate
from jaitra_core.runtime import CoreRuntime

BELOW_NORMAL_PRIORITY_CLASS = 0x4000


def build_runtime() -> CoreRuntime:
    repository_root = Path(os.environ.get("JAITRA_REPOSITORY_ROOT", Path.cwd())).resolve()
    config_path = Path(os.environ.get("JAITRA_CONFIG", repository_root / "config.yaml"))
    config = load_config(config_path)
    migrate(repository_root)
    configure_logging(config.logging.level)
    return CoreRuntime(config, repository_root=repository_root)


def lower_process_priority() -> None:
    """Run the core below normal priority on Windows; never fatal if Windows refuses."""
    if os.name != "nt":
        return
    import ctypes
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    # Declare 64-bit-safe types: GetCurrentProcess returns a pseudo-handle (-1) that is
    # truncated to an invalid 32-bit value if left as the default c_int.
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.GetCurrentProcess.argtypes = []
    kernel.SetPriorityClass.restype = wintypes.BOOL
    kernel.SetPriorityClass.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    if not kernel.SetPriorityClass(kernel.GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS):
        logging.getLogger(__name__).warning(
            "Could not lower core priority (WinError %s); continuing at normal priority",
            ctypes.get_last_error(),
        )


def run() -> None:
    runtime = build_runtime()
    lower_process_priority()
    app = create_app(runtime)
    server = uvicorn.Server(
        uvicorn.Config(
            app, host=runtime.config.server.host, port=runtime.config.server.port, log_config=None
        )
    )
    restart = win32event.CreateEvent(
        None, True, False, f"Local\\JaitraPlayCoreRestart-{os.getpid()}"
    )

    def watch_restart() -> None:
        win32event.WaitForSingleObject(restart, win32event.INFINITE)
        server.should_exit = True

    watcher = threading.Thread(target=watch_restart, name="core-restart", daemon=True)
    watcher.start()
    try:
        server.run()
    finally:
        win32event.SetEvent(restart)
        watcher.join()
        win32api.CloseHandle(restart)


if __name__ == "__main__":
    run()
