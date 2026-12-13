#!/usr/bin/env python3
"""Explicitly record a local microphone sample for offline voice diagnosis."""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import wave
import zipfile
from array import array
from datetime import UTC, datetime
from pathlib import Path


def read_wave(path: Path) -> tuple[list[array[int]], int, int, int]:
    with wave.open(str(path), "rb") as source:
        channels = source.getnchannels()
        rate = source.getframerate()
        width = source.getsampwidth()
        frames = source.getnframes()
        payload = source.readframes(frames)
    if width != 2:
        raise RuntimeError(f"Expected 16-bit PCM, received {width * 8}-bit audio")
    values = array("h")
    values.frombytes(payload)
    if sys.byteorder != "little":
        values.byteswap()
    separated = [array("h", values[channel::channels]) for channel in range(channels)]
    return separated, rate, width, frames


def channel_metrics(values: array[int], rate: int) -> dict[str, int | float]:
    frame_size = max(1, round(rate * 0.02))
    frame_rms = []
    for start in range(0, len(values), frame_size):
        frame = values[start : start + frame_size]
        frame_rms.append(math.sqrt(sum(value * value for value in frame) / len(frame)) / 32768)
    frame_rms.sort()

    def percentile(fraction: float) -> float:
        if not frame_rms:
            return 0.0
        return frame_rms[min(len(frame_rms) - 1, int(len(frame_rms) * fraction))]

    noise_rms, speech_rms = percentile(0.2), percentile(0.97)
    peak = max((abs(value) for value in values), default=0) / 32768
    rms = math.sqrt(sum(value * value for value in values) / max(1, len(values))) / 32768
    clipped = sum(abs(value) >= 32112 for value in values) / max(1, len(values)) * 100
    dc_offset = sum(values) / max(1, len(values)) / 32768
    snr = min(60.0, max(0.0, 20 * math.log10((speech_rms + 1e-7) / (noise_rms + 1e-7))))
    return {
        "peak": round(peak, 6), "rms": round(rms, 6), "dcOffset": round(dc_offset, 6),
        "noiseRms": round(noise_rms, 6),
        "speechRms": round(speech_rms, 6), "snrDb": round(snr, 1),
        "clippedPercent": round(clipped, 3),
    }


def analyse(path: Path) -> dict[str, object]:
    separated, rate, width, frames = read_wave(path)
    return {
        "channels": len(separated), "sampleRate": rate, "bits": width * 8,
        "durationMs": round(frames / rate * 1000),
        "perChannel": [channel_metrics(values, rate) for values in separated],
    }


def transcribe_channels(path: Path, model_path: Path) -> list[str] | str:
    try:
        import vosk  # type: ignore[import-not-found]
    except ImportError:
        return "Vosk is not installed for this Python account."
    if not model_path.is_dir():
        return f"Model not found at {model_path}"
    separated, rate, _width, _frames = read_wave(path)
    vosk.SetLogLevel(-1)
    model = vosk.Model(str(model_path))
    transcripts = []
    for values in separated:
        recognizer = vosk.KaldiRecognizer(model, rate)
        audio = values.tobytes()
        parts = []
        for offset in range(0, len(audio), 8000):
            if recognizer.AcceptWaveform(audio[offset : offset + 8000]):
                parts.append(str(json.loads(recognizer.Result()).get("text", "")))
        parts.append(str(json.loads(recognizer.FinalResult()).get("text", "")))
        transcripts.append(" ".join(part for part in parts if part).strip())
    return transcripts


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", help="Windows input name or index (default: system input)")
    parser.add_argument("--seconds", type=int, default=10, choices=range(5, 31))
    parser.add_argument("--channels", type=int, default=0, choices=range(9),
                        help="0 selects all available input channels up to eight")
    parser.add_argument("--model", type=Path, help="Vosk model directory")
    args = parser.parse_args(argv)
    if args.device is not None:
        args.device = args.device.strip()
        if not args.device or args.device.startswith("-"):
            parser.error("Expected an input name or nonnegative index")
        if args.device.isdecimal():
            args.device = int(args.device)
        elif args.device == "default":
            args.device = None
    return args


def main() -> int:
    args = parse_args()
    try:
        import sounddevice as sd
    except ImportError:
        print("Run with uv run --extra voice", file=sys.stderr)
        return 2
    root = Path(os.environ["LOCALAPPDATA"]) / "JaitraPlay"
    model = args.model or root / "models/vosk-model-small-en-us-0.15"
    target = root / "voice-samples" / datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    wav = target / "voice-sample.wav"
    try:
        info = sd.query_devices(args.device, "input")
        channels = args.channels or min(8, info["max_input_channels"])
        rate = int(info["default_samplerate"])
        sd.check_input_settings(device=args.device, channels=channels,
                                dtype="int16", samplerate=rate)
        print("This opt-in diagnostic SAVES audio locally.")
        print("Stay quiet for two seconds, then say Mimo, blue, red, three, elephant, circle.")
        print(f"Recording {args.seconds} seconds from {info['name']}...", flush=True)
        samples = sd.rec(args.seconds * rate, samplerate=rate, device=args.device,
                         channels=channels, dtype="int16", blocking=True)
        target.mkdir(parents=True, exist_ok=False)
        with wave.open(str(wav), "wb") as output:
            output.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
            output.writeframes(samples.tobytes())
    except (sd.PortAudioError, ValueError, OSError) as exc:
        print(f"Microphone recording failed: {exc}", file=sys.stderr)
        return 2
    metadata = {
        "createdAt": datetime.now(UTC).isoformat(), "requestedDevice": args.device,
        "requestedChannels": args.channels or "auto", "capturedChannels": channels,
        "analysis": analyse(wav), "inputDevice": info["name"],
        "transcriptsPerChannel": transcribe_channels(wav, model.resolve()),
    }
    (target / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    bundle = target.with_suffix(".zip")
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(wav, wav.name)
        archive.write(target / "metadata.json", "metadata.json")
    print(json.dumps(metadata["analysis"], indent=2))
    print(f"Saved diagnostic bundle: {bundle}")
    print("Review/listen to it before sharing; it contains the recorded voice and room audio.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
