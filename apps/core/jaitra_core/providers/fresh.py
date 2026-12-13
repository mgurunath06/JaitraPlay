"""Finite picture puzzle pools. Keys describe the task before wording or layout."""

from __future__ import annotations

from contextlib import closing
from dataclasses import dataclass, replace
from functools import lru_cache
from itertools import permutations
from uuid import uuid4

from jaitra_core.api.models import GeneratedQuestion, QuestionChoice, QuestionRequest
from jaitra_core.learning import Journal, Visit
from jaitra_core.providers.variety import (
    ANIMAL_SOUNDS,
    PROMPT_OPENERS,
    RHYME_FAMILIES,
    RNG,
    THEMES,
    local_question_candidates,
    normalized,
    shuffle_question_choices,
)

PICTURES = dict(
    [pair for theme in THEMES.values() for pair in theme]
    + [
        ("balloon", "🎈"),
        ("star", "⭐"),
        ("cake", "🎂"),
        ("hat", "🎩"),
        ("duck", "🦆"),
        ("frog", "🐸"),
        ("boat", "⛵"),
        ("kite", "🪁"),
        ("leaf", "🍃"),
        ("pear", "🍐"),
        ("rocket", "🚀"),
        ("bear", "🧸"),
        ("ball", "⚽"),
        ("book", "📕"),
        ("gift", "🎁"),
        ("cookie", "🍪"),
        ("turtle", "🐢"),
        ("snail", "🐌"),
        ("crab", "🦀"),
        ("bee", "🐝"),
    ]
)
BINARY = {"yes": "👍 Yes", "no": "👎 No"}
SHAPES = dict(
    zip(
        ["red", "blue", "yellow", "green", "purple", "brown", "orange", "black"],
        ["🔴", "🔵", "🟡", "🟢", "🟣", "🟤", "🟠", "⚫"],
        strict=True,
    )
)


@dataclass(frozen=True)
class Item:
    key: str
    kind: str
    objects: str
    level: int
    question: GeneratedQuestion
    source: str = "generated"


def puzzle(
    game: str,
    kind: str,
    args: str,
    level: int,
    prompt: str,
    choices: dict[str, str],
    answer: str,
    hint: str,
    topic: str | None = None,
) -> Item:
    q = GeneratedQuestion.model_validate(
        dict(
            activityId=game,
            prompt=prompt,
            hint=hint,
            choices=[QuestionChoice(value=k, label=v) for k, v in choices.items()],
            answer=answer,
            explanation=hint,
            provider="local",
            topic=topic,
        )
    )
    return Item(f"{kind}:{args}:{answer}", kind, args.split("/")[0], level, q)


def binary(
    game: str,
    kind: str,
    args: str,
    prompt: str,
    yes: bool,
    fact: str,
    topic: str | None = None,
    level: int = 1,
) -> Item:
    return puzzle(game, kind, args, level, prompt, BINARY, "yes" if yes else "no", fact, topic)


def generated(game: str, topic: str | None) -> list[Item]:
    items: list[Item] = []
    add = items.append
    pics = list(PICTURES)
    if game == "rhyme_time":
        for family in RHYME_FAMILIES:
            for word, icon in family:
                for other, image in [p for f in RHYME_FAMILIES for p in f if p[0] > word]:
                    add(
                        binary(
                            game,
                            "rhyme",
                            word + "/" + other,
                            f"{icon} {image} Do {word} and {other} rhyme?",
                            (other, image) in family,
                            "Listen to the ends of the words.",
                        )
                    )
    if game == "animal_sounds":
        for animal, icon, sound in ANIMAL_SOUNDS:
            for other, image, noise in ANIMAL_SOUNDS:
                if animal != other:
                    add(
                        puzzle(
                            game,
                            "listen",
                            animal + "/" + other,
                            2,
                            f"{sound}! Who made that sound?",
                            {animal: icon, other: image},
                            animal,
                            f"Listen for {sound}.",
                        )
                    )
                add(
                    binary(
                        game,
                        "sound",
                        animal + "/" + noise,
                        f"{icon} Does the {animal} say {noise}?",
                        sound == noise,
                        f"The {animal} says {sound}.",
                    )
                )
    if game in ("good_manners", "daily_routine"):
        scenes = (
            [
                ("Someone gives you", "Say thank you", "Grab more", "🙏", "😠"),
                ("You want to borrow", "Ask please", "Snatch it", "🤲", "😠"),
                ("You broke a friend's", "Say sorry", "Laugh at them", "😔", "😂"),
                ("A friend drops", "Help pick it up", "Kick it away", "🤝", "🦶"),
                ("A friend wants a turn with", "Share", "Hide it", "🤝", "🙈"),
                ("You find someone's", "Give it back", "Keep it", "🤲", "🙅"),
            ]
            if game == "good_manners"
            else [
                ("After playing with", "Tidy up", "Leave it out", "🧺", "🙅"),
                ("Before eating after touching", "Wash hands", "Skip washing", "🧼", "🙅"),
                ("You feel thirsty after playing with", "Drink water", "Stay thirsty", "💧", "🙅"),
                ("Before bed after playing with", "Brush teeth", "Eat sweets", "🪥", "🍬"),
                ("On a rainy walk with", "Take an umbrella", "Take a pillow", "☂️", "🛏️"),
                ("On a cold day outside with", "Wear a coat", "Wear a swimsuit", "🧥", "🩱"),
            ]
        )
        for obj, icon in PICTURES.items():
            for i, (scene, right, wrong, good, bad) in enumerate(scenes):
                add(
                    puzzle(
                        game,
                        "scene" + str(i),
                        obj,
                        1 + i % 2,
                        f"{scene} a toy {obj} {icon}. {right} or {wrong.lower()}?",
                        {"right": good + " " + right, "wrong": bad + " " + wrong},
                        "right",
                        right + ".",
                    )
                )
    if game in ("shapes_sorting", "colours_shapes") or topic == "colours":
        for a, b in permutations(SHAPES, 2):
            x, y = SHAPES[a], SHAPES[b]
            for kind, word, n, m in [
                ("more", "more", 3, 1),
                ("less", "fewer", 1, 2),
                ("odd", "only once", 1, 3),
                ("pair", "twice", 2, 3),
            ]:
                add(
                    puzzle(
                        game,
                        kind,
                        a + "/" + b,
                        1 + int(kind == "less"),
                        f"Which colour appears {word}? {x * n} {y * m}",
                        {a: x, b: y},
                        a,
                        "Count each colour.",
                        topic,
                    )
                )
            for shape, symbol in [("circle", "●"), ("square", "■"), ("triangle", "▲")]:
                add(
                    puzzle(
                        game,
                        "size" + shape,
                        a + "/" + b,
                        1,
                        f"Which {shape} is {'bigger' if a < b else 'smaller'}?",
                        {"big": symbol + " " + a, "small": symbol + " " + b},
                        "big" if a < b else "small",
                        "Look at their sizes.",
                        topic,
                    )
                )
                left = a < b
                add(
                    binary(
                        game,
                        "match",
                        a + "/" + b + "/" + shape,
                        f"{x} {symbol} {y} Is {a if left else b} left of the {shape}?",
                        left,
                        f"The {shape} is between {a} and {b}.",
                        topic,
                    )
                )
    if topic == "geography":
        for obj, icon in PICTURES.items():
            for direction, line in [("left", icon + " 🏠"), ("right", "🏠 " + icon)]:
                for ask in ("left", "right"):
                    add(
                        binary(
                            game,
                            "map",
                            obj + "/" + direction + "/" + ask,
                            f"{line} Is the {obj} on the {ask}?",
                            direction == ask,
                            f"It is on the {direction}.",
                            topic,
                        )
                    )
    for i, (a, x) in enumerate(PICTURES.items()):
        if game == "counting_numbers" or game == "thumbs_quiz":
            for n in range(1, 11):
                level = 1 + (n > 4) + (n > 7)
                if game == "counting_numbers":
                    nums = range(max(0, n - 2), max(0, n - 2) + 4)
                    add(
                        puzzle(
                            game,
                            "count",
                            a + "/" + str(n),
                            level,
                            f"How many? {x * n}",
                            {str(k): str(k) for k in nums},
                            str(n),
                            "Count each picture.",
                            topic,
                        )
                    )
                for k in (n, n + 1):
                    add(
                        binary(
                            game,
                            "check",
                            f"{a}/{n}/{k}",
                            f"{x * n} Can you see {k} here?",
                            n == k,
                            "Count each picture.",
                            topic,
                            level,
                        )
                    )
        if topic == "patterns" or game == "shapes_sorting":
            for j in range(1, 10):
                b, c = [pics[(i + j + k) % len(pics)] for k in range(2)]
                y, z = PICTURES[b], PICTURES[c]
                for kind, line, answer, level in [
                    ("ab", x + y + x + y + x, b, 1),
                    ("aab", x + x + y + x + x, b, 2),
                    ("abc", x + y + z + x + y, c, 3),
                    ("grow", x + y + x + x + y + x + x + x, b, 3),
                ]:
                    add(
                        puzzle(
                            game,
                            kind,
                            a + "/" + b,
                            level,
                            "What comes next? " + line + " ?",
                            {a: x, b: y, c: z},
                            answer,
                            "Follow the pictures.",
                            topic,
                        )
                    )
        if game in ("picture_guess", "thumbs_quiz") or topic in ("objects", "riddles"):
            for j in range(1, 13):
                if game == "thumbs_quiz" and j > 4:
                    break
                b = pics[(i + j) % len(pics)]
                y = PICTURES[b]
                if game == "thumbs_quiz":
                    ask = b if j % 2 else pics[(i + j + 1) % len(pics)]
                    add(
                        binary(
                            game,
                            "pair",
                            a + "/" + b,
                            f"{x} {y} Can you spot a {ask}?",
                            ask == b,
                            "Look at both pictures.",
                        )
                    )
                    continue
                if a[0] != b[0] and topic != "objects":
                    add(
                        puzzle(
                            game,
                            "initial",
                            a + "/" + b,
                            2,
                            f"Which starts with {a[0].upper()}? {a} or {b}?",
                            {a: x, b: y},
                            a,
                            "Listen to the first sound.",
                            topic,
                        )
                    )
                if topic == "objects":
                    first = x if j % 2 else PICTURES[pics[(i + 15) % len(pics)]]
                    add(
                        binary(
                            game,
                            "find",
                            a + "/" + b,
                            f"Can you find the {a} here? {first} {y}",
                            bool(j % 2),
                            "Look at the pictures.",
                            topic,
                        )
                    )
                    continue
                add(
                    puzzle(
                        game,
                        "odd",
                        a + "/" + b,
                        1,
                        f"Which is different? {x + y + x}",
                        {a: x, b: y},
                        b,
                        "Find the one with no twin.",
                        topic,
                    )
                )
    return items


def bank_key(q: GeneratedQuestion) -> str:
    game = q.activity_id
    text = q.prompt
    for opener in sorted(PROMPT_OPENERS[game], key=len, reverse=True):
        if text.startswith(opener):
            text = text[len(opener) :]
            break
    if game == "rhyme_time":
        return "rhyme-pick:" + q.explanation
    if game == "counting_numbers" and "pictures?" in text:
        return f"count:{text.split()[2]}/{q.answer}:{q.answer}"
    if game == "good_manners":
        text = text.split(" ", 1)[1].split(".")[0]
    elif game == "daily_routine":
        for name in ("Maya", "Ari", "Leah", "Sam", "Nia"):
            if name in text:
                text = text.split(name)[1].split(".")[0]
                break
    elif (
        game == "animal_sounds"
        or (game == "shapes_sorting" and "different" not in text)
        or game == "counting_numbers"
        and " or " not in text
    ):
        text = ""
    return f"bank:{normalized(text)}:{q.answer}"


# These activities have no non-reading choices in the original bank.
SCENES = {
    "thumbs_quiz": [
        ("swim", "fish", "🐟 Can a fish swim?", True, "Fish swim in water."),
        ("fly", "bus", "🚌 Can a bus fly?", False, "Buses drive on roads."),
        ("grow", "apple", "🍎 Do apples grow on trees?", True, "Apples grow on trees."),
        ("bark", "cat", "🐱 Does a cat bark?", False, "Cats meow."),
        ("roll", "ball", "⚽ Can a ball roll?", True, "Round balls roll."),
        ("eat", "shoe", "👟 Is a shoe a snack?", False, "Shoes go on feet."),
    ],
    "daily_routine": [
        ("wash", "hands", "🧼 Should we wash our hands before lunch?", True, "Soap and water!"),
        ("tidy", "blocks", "🧱 Should we leave blocks on the stairs?", False, "Put toys away."),
        ("brush", "teeth", "🪥 Do we brush our teeth before bed?", True, "Brush before bed."),
        ("dress", "socks", "🧦 Do socks go on our ears?", False, "Socks go on feet."),
        ("rain", "umbrella", "☂️ Does an umbrella keep rain off?", True, "It keeps us dry."),
        ("sleep", "pillow", "🛏️ Is bedtime for jumping on pillows?", False, "Time to rest."),
    ],
}


@lru_cache(maxsize=32)
def pool(game: str, topic: str | None) -> dict[str, Item]:
    result = {item.key: item for item in generated(game, topic)}
    for action, obj, prompt, yes, hint in SCENES.get(game, []):
        item = binary(game, action, obj, prompt, yes, hint)
        result[item.key] = replace(item, source="bank")
    if game == "thumbs_quiz":
        return result
    bank = local_question_candidates(game)
    for q in bank[:: len(PROMPT_OPENERS[game])]:
        if q.topic != topic:
            continue
        # Text-only options need reading. Use picture rounds in their place.
        if any(not c.color and c.label.isascii() and not c.label.isdigit() for c in q.choices):
            continue
        key = bank_key(q)
        result[key] = Item(key, "bank", q.answer, 1, q, "bank")
    return result


def choose(
    items: dict[str, Item],
    history: list[str],
    wrong: set[str],
    ready: dict[str, Item],
    round_number: int,
    focus: str = "",
) -> tuple[Item, bool]:
    seen = set(history)
    last = items.get(history[0]) if history else None
    for key in history[3:9]:
        if (
            key in wrong
            and key in items
            and (not last or (last.kind != items[key].kind and last.objects != items[key].objects))
        ):
            return items[key], True
    available = [v for k, v in items.items() if k not in seen]
    if not available:
        # Last occurrence, even if a prior cycle also contained the same key.
        return items[max(items, key=history.index)], False
    if last:
        different = [v for v in available if v.kind != last.kind and v.objects != last.objects]
        available = different or [v for v in available if v.objects != last.objects] or available
    level = min(3, 1 + round_number // 4)
    available = [v for v in available if v.level <= level] or available
    if focus and round_number % 3 == 0:
        available = [v for v in available if v.objects[:1] in focus] or available
    source = ("generated", "bank", "ai")[len(history) % 3]
    if source == "ai":
        for v in available:
            if candidate := ready.pop(v.key, None):
                return candidate, False
    options = [v for v in available if v.source == source] or available
    # Pick a task family first so large cartesian products do not drown out small ones.
    kind = RNG.choice(sorted({v.kind for v in options}))
    options = [v for v in options if v.kind == kind]
    if options[0].question.answer in ("yes", "no"):
        answer = RNG.choice(("yes", "no"))
        options = [v for v in options if v.question.answer == answer] or options
    return RNG.choice(options), False


def deliver(
    journal: Journal, game: str, request: QuestionRequest, ready: dict[str, Item]
) -> GeneratedQuestion:
    items = pool(game, request.topic)
    with closing(journal.connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        rows = journal.window(db, game)
        history = [r["signature"] for r in rows]
        wrong = {
            r["signature"]
            for i, r in enumerate(rows[:9])
            if r["correct"] == 0 and not r["revisit"] and r["signature"] not in history[:i]
        }
        item, revisit = choose(
            items,
            history,
            wrong,
            ready,
            0 if request.needed_hint else len(request.recent_prompts),
            request.weekly_letters,
        )
        ready.pop(item.key, None)
        token = str(uuid4())
        q = shuffle_question_choices(item.question)
        position = next((i for i, c in enumerate(q.choices) if c.value == q.answer), None)
        if revisit and position is not None:
            old = next(r for r in rows if r["signature"] == item.key)
            if position == old["position"]:
                q.choices = q.choices[1:] + q.choices[:1]
                position = (position - 1) % len(q.choices)
        journal.show(
            db,
            Visit(game=game, token=token, signature=item.key, revisit=revisit, position=position),
        )
        q.visit = token
        return q
