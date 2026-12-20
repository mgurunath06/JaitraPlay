"""Child-scoped learning journal. Reset starts a new epoch without deleting records."""

import sqlite3
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field


class Visit(BaseModel):
    game: str = Field(max_length=64)
    token: str = Field(max_length=64)
    signature: str = Field(max_length=500)
    revisit: bool = False
    correct: bool | None = None
    position: int | None = None


class Journal:
    def __init__(self, path: Path, child: str):
        self.path = path
        self.child = child

    def connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        return db

    def window(self, db: sqlite3.Connection, game: str) -> list[sqlite3.Row]:
        return db.execute(
            """SELECT * FROM (SELECT *, row_number() OVER (ORDER BY id DESC) AS n
               FROM learning WHERE child=? AND game=? AND archived=0)
               WHERE n<=200 OR shown>=unixepoch()-604800 ORDER BY id DESC""",
            (self.child, game),
        ).fetchall()

    def question_history(self, db: sqlite3.Connection, game: str) -> list[str]:
        rows = db.execute(
            """SELECT signature FROM learning
               WHERE child=? AND game=? AND archived=0 AND shown>unixepoch()-604800
               ORDER BY shown DESC, id DESC""",
            (self.child, game),
        )
        return [row["signature"] for row in rows]

    def show(self, db: sqlite3.Connection, visit: Visit) -> None:
        repeated = any(r["signature"] == visit.signature for r in self.window(db, visit.game))
        db.execute(
            """INSERT INTO learning(child,game,token,signature,correct,revisit,repeated,position)
               VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(child,token) DO UPDATE
               SET correct=coalesce(learning.correct,excluded.correct)""",
            (
                self.child,
                visit.game,
                visit.token,
                visit.signature,
                visit.correct,
                visit.revisit,
                repeated,
                visit.position,
            ),
        )

    def summary(self, db: sqlite3.Connection) -> dict[str, Any]:
        today = db.execute(
            """SELECT count(*), coalesce(sum(repeated),0) FROM learning
               WHERE child=? AND archived=0 AND revisit=0
               AND date(shown,'unixepoch','localtime')=date('now','localtime')""",
            (self.child,),
        ).fetchone()
        games = db.execute(
            "SELECT DISTINCT game FROM learning WHERE child=? AND archived=0", (self.child,)
        )
        return {
            "fresh": today[0] - today[1],
            "rate": round(100 * today[1] / max(1, today[0]), 1),
            "history": {game: [r["signature"] for r in self.window(db, game)] for (game,) in games},
        }
