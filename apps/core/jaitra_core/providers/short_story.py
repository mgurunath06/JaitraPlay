"""Local-only story generation for the picture picker."""

import json
import re
from typing import Literal

from pydantic import BaseModel

from jaitra_core.providers.ollama import MODEL, Ollama
from jaitra_core.providers.storybooks import BLOCKED_TOPIC_WORDS


class StoryChoices(BaseModel):
    hero: Literal["car", "train", "puppy", "Jaitra"]
    place: Literal["garden", "beach", "farm"]
    friend: Literal["rabbit", "duck", "bear"]


def write_story(local: Ollama, choices: StoryChoices) -> list[str]:
    if not local.installed:
        return []
    prompt = (
        "Write a gentle six-page English story for a four-year-old. "
        f"The hero is {choices.hero}, the setting is the {choices.place}, "
        f"and the friend is a {choices.friend}. Use these exact names. "
        "They discover a playful sound, take turns making music and end happy. "
        "No danger, fear, instructions or personal information. Return a JSON array "
        "of six strings, each two simple sentences of about twenty words total."
    )
    raw = local.complete(
        {
            "model": MODEL,
            "prompt": prompt,
            "think": False,
            "stream": False,
            "format": {"type": "array", "items": {"type": "string"}, "minItems": 6, "maxItems": 6},
            "options": {"num_predict": 400},
        }
    )
    pages = json.loads(raw)
    if not isinstance(pages, list) or len(pages) != 6:
        return []
    for page in pages:
        if not isinstance(page, str) or not re.fullmatch(r"""[a-zA-Z ,.!?'“”’\-]{8,220}""", page):
            return []
        if not 3 <= len(page.split()) <= 36:
            return []
    words = set(re.findall("[a-z]+", " ".join(pages).lower()))
    blocked = BLOCKED_TOPIC_WORDS | set(
        [
            "dead",
            "die",
            "hurt",
            "fight",
            "scary",
            "monster",
            "fire",
            "knife",
            "hit",
            "secret",
            "address",
            "phone",
            "password",
            "stranger",
            "kiss",
            "touch",
            "sex",
            "violence",
            "lost",
            "poison",
            "runaways",
        ]
    )
    if words & blocked or not all(v.lower() in words for v in choices.model_dump().values()):
        return []
    return pages
