"""One low-priority producer. The renderer never joins an inference request."""

import json
import logging
import threading
from collections import defaultdict
from contextlib import closing
from dataclasses import replace

from jaitra_core.learning import Journal
from jaitra_core.providers.fresh import Item, pool
from jaitra_core.providers.ollama import Ollama
from jaitra_core.providers.variety import RNG, normalized

GAMES = [
    "picture_guess",
    "thumbs_quiz",
    "animal_sounds",
    "good_manners",
    "daily_routine",
    "rhyme_time",
    "counting_numbers",
    "shapes_sorting",
    "colours_shapes",
    "riddle_guess",
]
TOPICS = ["objects", "riddles", "patterns", "geography", "colours"]


def features(text: str) -> set[str]:
    # Sparse concept embedding: collapse common paraphrases before cosine comparison.
    synonyms = {
        "spot": "find",
        "see": "find",
        "locate": "find",
        "choose": "pick",
        "select": "pick",
        "larger": "bigger",
        "little": "small",
        "fewer": "less",
    }
    ignore = {"a", "the", "please", "can", "you", "mimo", "is", "now", "carefully"}
    return {synonyms.get(w, w) for w in normalized(text).split() if w not in ignore}


def similar(a: set[str], b: set[str]) -> bool:
    return bool(a and b) and len(a & b) ** 2 >= 0.90**2 * len(a) * len(b)


def validated(seed: Item, raw: str, others: list[Item]) -> Item | None:
    q = seed.question
    data = json.loads(raw)
    prompt = data["prompt"]
    if (
        data["answer"] != q.answer
        or not any(c.value == q.answer for c in q.choices)
        or len(prompt.split()) > 15
        or len(prompt) > 180
        or not q.choices
        or any(c.label.isascii() and not c.label.isdigit() for c in q.choices)
    ):
        return None

    # Restrict rewrites to friendly framing of the vetted task. Preserve order,
    # negation, symbols and numbers, even if the model returns valid JSON.
    def content(text: str) -> list[str]:
        return [
            w
            for w in normalized(text).split()
            if w
            not in {"please", "mimo", "says", "lets", "hey", "friend", "now", "look", "carefully"}
        ]

    if content(prompt) != content(q.prompt):
        return None
    vector = features(prompt)
    for old in others:
        if (
            seed.key == old.key
            or normalized(prompt) == normalized(old.question.prompt)
            or similar(vector, features(old.question.prompt))
        ):
            return None
    return replace(seed, source="ai", question=q.model_copy(update={"prompt": prompt}))


class Refill:
    def __init__(self, local: Ollama, journal: Journal):
        self.local = local
        self.journal = journal
        self.stop = threading.Event()
        self.ready: dict[str, dict[str, Item]] = defaultdict(dict)
        self.worker: threading.Thread | None = None

    @property
    def running(self) -> bool:
        return self.worker is not None and self.worker.is_alive() and not self.stop.is_set()

    def start(self) -> None:
        if self.local.installed:
            self.worker = threading.Thread(target=self.run, daemon=True, name="picture-refill")
            self.worker.start()

    def run(self) -> None:
        index = 0
        while not self.stop.wait(2):
            if self.local.paused.is_set():
                continue
            game = GAMES[index % len(GAMES)]
            topic = TOPICS[index // len(GAMES) % len(TOPICS)] if game == "riddle_guess" else None
            index += 1
            queue = self.ready[game]
            if len(queue) >= 30:
                continue
            try:
                items = pool(game, topic)
                with closing(self.journal.connect()) as db:
                    seen = {r["signature"] for r in self.journal.window(db, game)}
                options = [
                    v
                    for k, v in items.items()
                    if k not in seen
                    and k not in queue
                    and v.source == "generated"
                    and len(v.question.prompt.split()) <= 15
                ]
                if not options or self.local.paused.is_set():
                    continue
                seed = RNG.choice(options)
                raw = self.local.rewrite(seed.question)
                if self.stop.is_set() or self.local.paused.is_set():
                    continue
                others = [v for k, v in items.items() if k in seen or v.source == "bank"]
                item = validated(seed, raw, others + list(queue.values()))
                if item:
                    queue[item.key] = item
            except Exception:
                logging.getLogger(__name__).debug("Idle refill skipped", exc_info=True)
                self.stop.wait(8)
