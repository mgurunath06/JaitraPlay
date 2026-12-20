"""Private, verified snapshots shared by the identity writers and core."""

import hashlib
import json
import logging
import re
import shutil
import sqlite3
import threading
from contextlib import closing
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from jaitra_core.paths import private

STAMP = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}(?:-[0-9]{6})?")


def copy_db(source: Path, target: Path) -> None:
    with (
        closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src,
        closing(sqlite3.connect(target)) as dst,
    ):
        src.backup(dst)
        if dst.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("Invalid database")


def hashes(folder: Path) -> dict[str, str]:
    files = list((folder / "identity").rglob("*")) + [folder / "jaitra.db"]
    return {
        p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in files
        if p.is_file()
    }


def _usable(snapshot: Path) -> bool:
    # A snapshot written by another account (e.g. an elevated run) may be unreadable here.
    # Skip it instead of failing every backup and the core bootstrap.
    try:
        return (snapshot / "manifest.json").is_file()
    except OSError as exc:
        logging.warning("Skipping unreadable backup %s: %s", snapshot.name, exc)
        return False


class Backups:
    def __init__(self, state: Path):
        self.state = state.resolve()
        self.root = (self.state.parent if self.state.name == "state" else self.state) / "backups"
        self.lock = threading.RLock()
        self.stop = threading.Event()

    def dates(self) -> list[str]:
        with self.lock:
            return sorted(
                (p.name for p in self.root.glob("*") if STAMP.fullmatch(p.name) and _usable(p)),
                reverse=True,
            )

    def rotate(self) -> None:
        # Retire snapshots outside retention without destroying historical data.
        days: set[str] = set()
        months: set[str] = set()
        for name in self.dates():
            day, month = name[:10], name[:7]
            if (day in days and day != datetime.now().date().isoformat()) or (
                len(days) >= 14 and day not in days and month in months
            ):
                archive = self.root / "archive"
                archive.mkdir(exist_ok=True)
                (self.root / name).rename(archive / name)
            days.add(day)
            months.add(month)

    def snapshot(self) -> Path:
        with self.lock:
            self.root.mkdir(parents=True, exist_ok=True)
            private(self.root)
            stamp = datetime.now().strftime("%Y-%m-%d_%H%M")
            target = self.root / stamp
            index = 0
            while target.exists() or (self.root / "archive" / target.name).exists():
                index += 1
                target = self.root / f"{stamp}-{index:06d}"
            with TemporaryDirectory(dir=self.root) as temp:
                stage = Path(temp) / "snapshot"
                identity = self.state / "identity"
                if identity.exists():
                    shutil.copytree(identity, stage / "identity")
                else:
                    (stage / "identity").mkdir(parents=True)
                db = self.state / "jaitra.db"
                if db.exists():
                    copy_db(db, stage / db.name)
                (stage / "manifest.json").write_text(json.dumps(hashes(stage)))
                stage.rename(target)
            self.rotate()
            return target

    def daily(self) -> None:
        last = datetime.now().date()
        while not self.stop.wait(60):
            today = datetime.now().date()
            if today != last:
                try:
                    self.snapshot()
                    last = today
                except Exception:
                    logging.exception("Daily backup failed")

    def restore(self, name: str, migrations: Path) -> None:
        from jaitra_core import __version__
        from jaitra_core.identity import IdentityStore, PeopleStore
        from jaitra_core.persistence.database import Database

        with self.lock, TemporaryDirectory(dir=self.root) as temp:
            if name not in self.dates():
                raise ValueError("Unknown backup")
            stage = Path(temp) / "state"
            shutil.copytree(self.root / name, stage)
            if hashes(stage) != json.loads((stage / "manifest.json").read_text()):
                raise ValueError("Damaged backup")
            # Reject incomplete restores and protect unreadable live profiles.
            for folder in (stage, self.state):
                IdentityStore(folder).read()
                people = PeopleStore(folder)
                for path in people.directory.glob("*.json"):
                    people._read(path)
            db = stage / "jaitra.db"
            if db.exists():
                check = Database(db, migrations)
                try:
                    check.open()
                    check.migrate(__version__)
                    if not check.integrity_check():
                        raise ValueError("Invalid database")
                finally:
                    check.close()
            before = self.snapshot()
            live = self.state / "identity"
            old = Path(temp) / "previous"
            if live.exists():
                live.rename(old)
            try:
                (stage / "identity").rename(live)
                if db.exists():
                    copy_db(db, self.state / db.name)
            except Exception:
                if live.exists():
                    live.rename(stage / "identity")
                if old.exists():
                    old.rename(live)
                if (before / "jaitra.db").exists():
                    copy_db(before / "jaitra.db", self.state / "jaitra.db")
                raise
