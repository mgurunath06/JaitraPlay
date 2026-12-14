from collections import defaultdict
from collections.abc import Callable
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from jaitra_core.persistence import Database

Backend = Literal["CPU", "GPU", "offline"]


class NumericRecord(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Check(NumericRecord):
    camera: float
    face: float
    hands: float
    landmarker: float
    faceDevice: Backend
    handsDevice: Backend
    landmarkerDevice: Backend
    p50: float | None
    p95: float | None
    matched: int = Field(ge=0, le=5)
    status: Literal["pass", "warn", "fail"]


class Event(NumericRecord):
    game: Literal["road", "express", "letters", "labels"]
    gesture: Literal[
        "thumb",
        "palm",
        "wheel",
        "smile",
        "mouth",
        "point",
        "run",
        "arms",
        "pump",
        "jump",
        "lean",
        "head",
        "push",
        "body",
        "zone",
        "wave",
        "clap",
        "raise",
    ]
    outcome: Literal["action", "false", "miss"]
    confidence: float | None = None
    hold: float | None = None
    handPx: float | None = None
    visibility: float | None = None
    left: float | None = None
    right: float | None = None
    jaw: float | None = None


class FaceCheck(NumericRecord):
    similarity: float
    held_out: float
    threshold: float


class EmotionCount(NumericRecord):
    emotion: Literal["happy", "sad", "surprised", "upset", "tired", "neutral"]


class DailyEmotion(EmotionCount):
    day: str
    count: int


record_type = TypeAdapter[Event | Check | FaceCheck | DailyEmotion](
    Event | Check | FaceCheck | DailyEmotion
)


def count_emotion(db: Database, item: EmotionCount, snapshot: Callable[[], object]) -> None:
    day = date.today().isoformat()
    with db.transaction() as conn:
        existing = conn.execute(
            "SELECT 1 FROM tuning WHERE json_extract(payload,'$.day') = ? LIMIT 1", (day,)
        ).fetchone()
    if not existing:
        snapshot()
    with db.transaction() as conn:
        row = conn.execute(
            "SELECT rowid, payload FROM tuning WHERE json_extract(payload,'$.day') = ? "
            "AND json_extract(payload,'$.emotion') = ?",
            (day, item.emotion),
        ).fetchone()
        if row:
            previous = DailyEmotion.model_validate_json(row["payload"])
            payload = previous.model_copy(update={"count": previous.count + 1})
            conn.execute(
                "UPDATE tuning SET payload = ? WHERE rowid = ?",
                (
                    payload.model_dump_json(),
                    row["rowid"],
                ),
            )
        else:
            payload = DailyEmotion(emotion=item.emotion, day=day, count=1)
            conn.execute(
                "INSERT INTO tuning(recorded,payload) VALUES (unixepoch(?),?)",
                (day, payload.model_dump_json()),
            )


def prune(db: Database) -> None:
    with db.transaction() as conn:
        conn.execute("DELETE FROM tuning WHERE recorded <= unixepoch() - 604800")


def save(db: Database, item: Check | Event | FaceCheck) -> None:
    prune(db)
    with db.transaction() as conn:
        conn.execute("INSERT INTO tuning(payload) VALUES (?)", (item.model_dump_json(),))


def propose(rows: list[dict[str, str | float]]) -> dict[str, float]:
    # Only suggest changes with sufficient evidence. Never apply them during play.
    result = {}
    for row in rows:
        if row["gesture"] not in ("thumb", "palm") or float(row["count"]) < 10:
            continue
        key = f"{row['game']}.{row['gesture']}"
        if float(row["false"]) > float(row["count"]) * 0.2:
            result[key + ".confidence"] = 0.47
        elif float(row["miss"]) > float(row["count"]) * 0.15:
            if float(row.get("handPx50", 100)) < 65:
                result[key + ".confidence"] = 0.38
            if float(row.get("hold50", 500)) < 250:
                result[key + ".response"] = 0.39
    return result


def summary(db: Database) -> dict[str, object]:
    prune(db)
    groups: dict[tuple[str, str], list[Event]] = defaultdict(list)
    check = None
    with db.transaction() as conn:
        for record in conn.execute("SELECT payload FROM tuning ORDER BY rowid"):
            item = record_type.validate_json(record[0])
            if isinstance(item, Event):
                groups[item.game, item.gesture].append(item)
            elif isinstance(item, Check):
                check = item
    rows: list[dict[str, str | float]] = []
    for (game, gesture), events in groups.items():
        row: dict[str, str | float] = dict(game=game, gesture=gesture, count=len(events))
        for outcome in ("false", "miss"):
            row[outcome] = sum(e.outcome == outcome for e in events)
        for field in ("confidence", "hold", "handPx", "visibility", "left", "right", "jaw"):
            values = sorted(v for e in events if (v := getattr(e, field)) is not None)
            if values:
                for q in (10, 50, 95):
                    row[field + str(q)] = round(values[(len(values) * q - 1) // 100], 3)
        rows.append(row)
    return {"check": check, "events": rows, "proposals": propose(rows)}
