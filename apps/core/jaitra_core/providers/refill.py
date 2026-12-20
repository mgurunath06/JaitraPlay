"""One low-priority producer. The renderer never joins an inference request."""

import json
import logging
import threading
from collections import defaultdict
from contextlib import closing
from dataclasses import replace
from itertools import cycle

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
    try:
        data = json.loads(raw)
        prompt = data["prompt"]
        answer = data["answer"]
    except (ValueError, KeyError, TypeError):
        return None
    # A second, deterministic pass checks the answer against the curated
    # puzzle. Only an approved Mimo introduction can change. Never display
    # model-supplied choices, hints or explanations.
    if (
        answer != q.answer
        or sum(c.value == answer for c in q.choices) != 1
        or not isinstance(prompt, str)
        or len(prompt.split()) > 15
        or len(prompt) > 180
        or prompt not in {prefix + q.prompt for prefix in MIMO}
    ):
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


MIMO = ("", "Please ", "Hey, friend! ", "Mimo says, ", "Look carefully! ")
AGE_BAND = "4-5"
TARGET = 30
POOLS = [(game, None) for game in GAMES if game != "riddle_guess"] + [
    ("riddle_guess", topic) for topic in TOPICS
]
logger = logging.getLogger(__name__)


class Refill:
    def __init__(self, local: Ollama, journal: Journal):
        self.local = local
        self.journal = journal
        self.stop = threading.Event()
        self.ready: dict[tuple[str, str, str | None], dict[str, Item]] = defaultdict(dict)
        self.worker: threading.Thread | None = None

    @property
    def running(self) -> bool:
        return self.worker is not None and self.worker.is_alive() and not self.stop.is_set()

    def queue(self, game: str, topic: str | None) -> dict[str, Item]:
        return self.ready[AGE_BAND, game, topic]

    def start(self) -> None:
        if not self.running:
            self.worker = threading.Thread(target=self.run, daemon=True, name="picture-refill")
            self.worker.start()

    def fill(self, game: str, topic: str | None, *, rewrite: bool) -> None:
        queue = self.queue(game, topic)
        if len(queue) >= TARGET and (
            not rewrite or sum(v.source == "ai" for v in queue.copy().values()) >= TARGET // 3
        ):
            return
        items = pool(game, topic)
        with closing(self.journal.connect()) as db:
            seen = set(self.journal.question_history(db, game))
        for key in seen:
            queue.pop(key, None)
        options = [v for k, v in items.items() if k not in seen and k not in queue]
        for item in RNG.sample(options, min(len(options), TARGET - len(queue))):
            queue[item.key] = item

        snapshot = queue.copy()
        seeds = [v for v in snapshot.values() if v.source == "generated"]
        if not rewrite or not seeds or self.local.paused.is_set():
            return
        seed = RNG.choice(seeds)
        others = [v for k, v in items.items() if k in seen or v.source == "bank"]
        others.extend(v for v in snapshot.values() if v.key != seed.key)
        try:
            raw = self.local.rewrite(seed.question, introductions=MIMO)
            candidate = validated(seed, raw, others)
        except (ValueError, KeyError, TypeError):
            candidate = None
        if candidate is None:
            logger.warning("Rejected question for %s (%s)", game, seed.key)
        elif seed.key in queue and not self.stop.is_set():
            queue[seed.key] = candidate

    def run(self) -> None:
        # Warm every curated pool before the first potentially slow inference.
        for index, (game, topic) in enumerate(cycle(POOLS)):
            warm = index < len(POOLS)
            if self.stop.wait(0.05 if warm else 2):
                return
            try:
                rewrite = not warm and not self.local.paused.is_set() and self.local.installed
                self.fill(game, topic, rewrite=rewrite)
            except Exception:
                logger.debug("Idle refill skipped", exc_info=True)
