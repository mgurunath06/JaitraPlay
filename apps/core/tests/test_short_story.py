import json
from unittest.mock import Mock, patch

from jaitra_core.providers.ollama import Ollama
from jaitra_core.providers.short_story import StoryChoices, write_story


def test_story_guard() -> None:
    choices = StoryChoices(hero="train", place="garden", friend="duck")
    local = Mock(installed=True)
    page = "The train and duck sang in the garden."
    local.complete.return_value = json.dumps([page] * 6)
    assert write_story(local, choices) == [page] * 6
    assert local.complete.call_args.args[0]["options"]["num_ctx"] == 2048
    for pages in ([page], [page] * 5 + ["A scary monster!"], ["A happy day."] * 6):
        local.complete.return_value = json.dumps(pages)
        assert write_story(local, choices) == []


def test_story_uses_selected_model() -> None:
    local = Ollama()
    local.preferred = "other"
    page = "The train and duck sang in the garden."
    api = Mock(side_effect=[
        {"models": [{"name": "other", "size": 100}, {"name": "qwen3:4b", "size": 200}]},
        {"response": json.dumps([page] * 6)},
    ])

    with patch.object(local, "api", api), patch.object(local, "executable", return_value=True):
        assert write_story(local, StoryChoices(hero="train", place="garden", friend="duck"))
    assert api.call_args.args[1]["model"] == "other"
