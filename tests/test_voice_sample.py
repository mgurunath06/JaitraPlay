import importlib.util
import sys
import wave
from array import array
from pathlib import Path
from types import ModuleType
from unittest.mock import Mock

import pytest


def load_script(repository_root: Path) -> ModuleType:
    path = repository_root / "deploy" / "scripts" / "capture-voice-sample.py"
    spec = importlib.util.spec_from_file_location("capture_voice_sample", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_voice_sample_reports_format_levels_and_clipping(
    tmp_path: Path, repository_root: Path
) -> None:
    sample = tmp_path / "sample.wav"
    values = array("h", [32767, -32768] * 1600)
    with wave.open(str(sample), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(16000)
        output.writeframes(values.tobytes())

    metrics = load_script(repository_root).analyse(sample)

    assert metrics["sampleRate"] == 16000
    assert metrics["channels"] == 1
    assert metrics["durationMs"] == 200
    channel = metrics["perChannel"][0]
    assert channel["peak"] >= 0.999
    assert channel["clippedPercent"] == 100


def test_channel_probe_uses_reported_maximum(
    repository_root: Path, tmp_path: Path, monkeypatch
) -> None:
    module = load_script(repository_root)
    device = Mock()
    device.query_devices.return_value = {
        "max_input_channels": 4, "default_samplerate": 16000, "name": "EMEET",
    }
    device.rec.return_value = array("h", [0] * 640)
    monkeypatch.setitem(sys.modules, "sounddevice", device)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(sys, "argv", ["capture", "--device", "2"])
    assert module.main() == 0
    device.rec.assert_called_once_with(
        160000, samplerate=16000, device=2, channels=4, dtype="int16", blocking=True
    )
    with wave.open(str(next(tmp_path.rglob("*.wav"))), "rb") as recorded:
        assert recorded.getnchannels() == 4


def test_diagnostic_transcription_streams_bounded_chunks(
    tmp_path: Path, repository_root: Path, monkeypatch
) -> None:
    sample = tmp_path / "sample.wav"
    with wave.open(str(sample), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(16000)
        output.writeframes(array("h", [100] * 9000).tobytes())
    chunks: list[int] = []

    class Recognizer:
        def __init__(self, _model, _rate):
            pass

        def AcceptWaveform(self, audio: bytes) -> bool:
            chunks.append(len(audio))
            return len(chunks) == 1

        def Result(self) -> str:
            return '{"text":"blue"}'

        def FinalResult(self) -> str:
            return '{"text":"circle"}'

    fake_vosk = ModuleType("vosk")
    fake_vosk.SetLogLevel = lambda _level: None
    fake_vosk.Model = lambda _path: object()
    fake_vosk.KaldiRecognizer = Recognizer
    monkeypatch.setitem(sys.modules, "vosk", fake_vosk)
    model = tmp_path / "model"
    model.mkdir()

    assert load_script(repository_root).transcribe_channels(sample, model) == ["blue circle"]
    assert chunks == [8000, 8000, 2000]


def test_capture_defaults_and_windows_devices(repository_root: Path) -> None:
    parse_args = load_script(repository_root).parse_args
    args = parse_args([])
    assert (args.device, args.channels, args.seconds) == (None, 0, 10)
    assert parse_args(["--device", "0"]).device == 0
    args = parse_args(["--device", "EMEET USB", "--seconds", "5", "--channels", "2"])
    assert (args.device, args.channels, args.seconds) == ("EMEET USB", 2, 5)


@pytest.mark.parametrize("flag,value", [
    ("--seconds", "4"), ("--seconds", "31"), ("--channels", "9"), ("--device", "-1"),
])
def test_invalid_capture_arguments(flag: str, value: str, repository_root: Path) -> None:
    parse_args = load_script(repository_root).parse_args
    with pytest.raises(SystemExit) as error:
        parse_args([flag, value])
    assert error.value.code == 2
