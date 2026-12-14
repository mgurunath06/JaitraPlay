"""Entry point used by the scheduled tasks: `pythonw run.py agent|helper`.

Runs the role in a child process and restarts it whenever it exits (crash, self-update, restart
request), so the remote tool keeps working without anyone at the PC.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def supervise(role: str) -> None:
    flags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
    failures = 0
    while True:
        started = time.time()
        child = subprocess.Popen([sys.executable, os.path.join(HERE, "run.py"), role, "--child"],
                                 cwd=os.path.dirname(HERE), creationflags=flags)
        child.wait()
        failures = failures + 1 if time.time() - started < 30 else 0
        time.sleep(min(60, 3 * (failures + 1)))


def main() -> None:
    role = sys.argv[1] if len(sys.argv) > 1 else "agent"
    if "--child" not in sys.argv:
        supervise(role)
        return
    if role == "agent":
        from jaitra_remote.agent import main as run
    elif role == "helper":
        from jaitra_remote.helper import main as run  # type: ignore[assignment]
    else:
        raise SystemExit(f"unknown role {role}")
    run()


if __name__ == "__main__":
    main()
