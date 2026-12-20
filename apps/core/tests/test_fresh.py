import json
from contextlib import closing
from pathlib import Path

import anyio
import pytest
from httpx import ASGITransport, AsyncClient
from jaitra_core.api.app import create_app
from jaitra_core.api.models import QuestionRequest
from jaitra_core.config import AppConfig
from jaitra_core.learning import Journal, Visit
from jaitra_core.persistence import Database
from jaitra_core.providers.fresh import bank_key, choose, deliver, pool
from jaitra_core.providers.refill import GAMES, TOPICS, features, similar, validated
from jaitra_core.runtime import CoreRuntime


@pytest.fixture
def journal(tmp_path: Path, repository_root: Path) -> Journal:
    database = Database(tmp_path / "jaitra.db", repository_root / "migrations")
    database.open()
    database.migrate("test")
    database.close()
    return Journal(database.path, "A")


def test_restart_revisit_and_child_scope(journal: Journal) -> None:
    game = "counting_numbers"
    request = QuestionRequest(fresh=True)
    first = deliver(journal, game, request, {})
    with closing(journal.connect()) as db, db:
        db.execute("UPDATE learning SET correct=0")
        assert not Journal(journal.path, "B").window(db, game)
    for _ in range(12):
        deliver(Journal(journal.path, "A"), game, request, {})
    with closing(journal.connect()) as db:
        rows = journal.window(db, game)
        reviews = [r for r in rows if r["revisit"]]
        assert len(reviews) == 1
        assert reviews[0]["signature"] == rows[-1]["signature"]
        assert reviews[0]["position"] != rows[-1]["position"]
        assert rows[-1]["token"] == first.visit
        assert sum(r["repeated"] for r in rows) == 1
        assert journal.summary(db)["fresh"] == 12


def test_window_is_union_and_visit_is_idempotent(journal: Journal) -> None:
    with closing(journal.connect()) as db, db:
        db.executemany(
            "INSERT INTO learning(child,game,token,signature,revisit,repeated) "
            "VALUES('A','test',?,?,0,0)",
            [(str(i), str(i)) for i in range(205)],
        )
        assert len(journal.window(db, "test")) == 205
        db.execute("UPDATE learning SET shown=unixepoch()-700000")
        assert len(journal.window(db, "test")) == 200
        for correct in [None, False, True]:
            journal.show(db, Visit(game="test", signature="1", token="new", correct=correct))
        latest = journal.window(db, "test")[0]
        assert not latest["repeated"] and latest["correct"] == 0


def test_signature_queue_and_exhaustion() -> None:
    items = pool("counting_numbers", None)
    assert {item.level for item in items.values()} == {1, 2, 3}
    seed = next(i for i in items.values() if i.source == "generated" and i.level == 1)
    q = seed.question
    raw = json.dumps(dict(prompt="Please " + q.prompt, answer=q.answer))
    assert validated(seed, raw, [seed]) is None
    assert validated(seed, json.dumps(dict(prompt=q.prompt, answer="nope")), []) is None
    assert similar(features("Please find the apple!"), features("Find apple"))
    item = validated(seed, raw, [])
    assert item
    queue = {item.key: item}
    assert choose(items, ["one", "two"], set(), queue, 2)[0].source == "ai"
    assert not queue
    assert choose(items, [], set(), queue, 0)[0].level == 1
    assert choose({item.key: item}, [item.key], set(), queue, 1) == (item, False)
    bank = next(i.question for i in items.values() if i.source == "bank")
    assert bank_key(bank) == bank_key(bank.model_copy(update={"choices": bank.choices[::-1]}))


@pytest.mark.parametrize("game", GAMES)
def test_three_days(game: str) -> None:
    # Four 5-minute sessions per day at 15 seconds per round, default topic mix.
    topics = (
        ["objects"] * 7 + ["riddles"] * 4 + ["colours"] * 3 + ["geography"] * 2 + ["patterns"] * 4
    )
    history: list[str] = []
    for _day in range(3):
        for _session in range(4):
            for step in range(20):
                items = pool(game, topics[step] if game == "riddle_guess" else None)
                item, review = choose(items, history, set(), {}, step)
                assert not review and item.key not in history
                q = item.question
                assert q.kind == "room_hunt" or sum(c.value == q.answer for c in q.choices) == 1
                history.insert(0, item.key)
    assert {"generated", "bank"} == {v.source for v in items.values()}
    if game == "riddle_guess":
        assert set(topics) == set(TOPICS)


def test_learning_api_backup_and_paused_delivery(config: AppConfig, repository_root: Path) -> None:
    runtime = CoreRuntime(config, repository_root=repository_root)
    runtime.start()

    async def exercise() -> None:
        transport = ASGITransport(app=create_app(runtime, manage_lifecycle=False))
        async with AsyncClient(transport=transport, base_url="http://test/api/v1/") as client:
            await client.post("game-focus?active=true")
            q = (await client.post("activities/thumbs_quiz/question", json={"fresh": True})).json()
            assert q["visit"] and len(q["choices"]) == 2
            for game in ("thumbs_quiz", "spot_difference", "odd_one", "build_story", "locopilot"):
                earned = await client.post(f"stickers/{game}")
                assert earned.status_code == 200
                assert any(item["activity"] == game for item in earned.json())
            await client.post(
                "learning",
                json=dict(token=q["visit"], game="thumbs_quiz", signature="", correct=False),
            )
            with closing(runtime.journal.connect()) as db:
                assert runtime.journal.window(db, "thumbs_quiz")[0]["correct"] == 0
            assert (await client.get("learning")).json()["fresh"] == 1
            before = set(runtime.backups.dates())
            assert (await client.delete("learning")).json()["history"] == {}
            assert set(runtime.backups.dates()) - before
            with closing(runtime.journal.connect()) as db:
                assert db.execute("SELECT archived FROM learning").fetchone()[0] == 1

    try:
        anyio.run(exercise)
    finally:
        runtime.stop()
