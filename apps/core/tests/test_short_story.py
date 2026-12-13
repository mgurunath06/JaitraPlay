import json
from unittest.mock import Mock

from jaitra_core.providers.ollama import MODEL
from jaitra_core.providers.short_story import StoryChoices, write_story


def test_story_guard() -> None:
    choices = StoryChoices(hero="train", place="garden", friend="duck")
    local = Mock(installed=True)
    page = "The train and duck sang in the garden."
    local.complete.return_value = json.dumps([page] * 6)
    assert write_story(local, choices) == [page] * 6
    assert local.complete.call_args.args[0]["model"] == MODEL
    for pages in ([page], [page] * 5 + ["A scary monster!"], ["A happy day."] * 6):
        local.complete.return_value = json.dumps(pages)
        assert write_story(local, choices) == []
