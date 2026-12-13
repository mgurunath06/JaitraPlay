"""ArcFace inference on already aligned RGB crops."""

from __future__ import annotations

import base64
import hashlib
import io
import logging
import os
import sys
import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    import numpy as np

from jaitra_core.config.models import FaceConfig

MODEL = Path("models/w600k_r50.onnx")
SHA256 = "4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43"
CPU = "CPUExecutionProvider"
PROVIDERS = ("CUDAExecutionProvider", "DmlExecutionProvider", CPU)
log = logging.getLogger(__name__)


def verify(path: Path) -> None:
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != SHA256:
            raise ValueError("Invalid ArcFace model checksum")


def decode(crop: str) -> np.ndarray[Any, Any]:
    import numpy as np
    from PIL import Image

    try:
        data = base64.b64decode(crop, validate=True)
        with Image.open(io.BytesIO(data), formats=["JPEG"]) as image:
            if image.size != (112, 112):
                raise ValueError
            return np.asarray(image.convert("RGB"), dtype=np.float32)
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Expected 112x112 base64 JPEG") from exc


def decide(scores: list[tuple[float, str]], config: FaceConfig) -> dict[str, object]:
    if not scores:
        return {"name": None, "similarity": None, "decision": "reject"}
    ranked = sorted(scores, reverse=True)
    best, name = ranked[0]
    clear = len(ranked) == 1 or best - ranked[1][0] >= config.margin
    if best >= config.accept and clear:
        return {"name": name, "similarity": best, "decision": "accept"}
    return {
        "name": None,
        "similarity": best,
        "decision": "reject" if best <= config.reject else "uncertain",
    }


class FaceEngine:
    def __init__(self, root: Path, providers: tuple[str, ...] = PROVIDERS) -> None:
        self.path = root / MODEL
        self.providers = providers
        self.session: Any = None
        self.lock = threading.Lock()
        self.timer: threading.Timer | None = None
        self.deadline = 0.0
        self.managed = False

    def _load(self) -> None:
        verify(self.path)
        import numpy as np
        import onnxruntime as ort  # type: ignore[import-untyped]

        available = ort.get_available_providers()
        for provider in self.providers:
            if provider not in available:
                continue
            try:
                if provider == PROVIDERS[0]:
                    # cuDNN loads extra engine DLLs by name during the first convolution.
                    bins = Path(sys.prefix) / "Lib/site-packages/nvidia"
                    paths = os.environ.get("PATH", "").split(os.pathsep)
                    extra = [str(d) for d in bins.glob("*/bin") if str(d) not in paths]
                    if extra:
                        os.environ["PATH"] = os.pathsep.join(extra + paths)
                    ort.preload_dlls(directory="")
                options = ort.SessionOptions()
                options.intra_op_num_threads = 4
                # buffalo_l declares a singleton output even for dynamic batches.
                options.log_severity_level = 3
                options.enable_mem_pattern = provider != "DmlExecutionProvider"
                session = ort.InferenceSession(str(self.path), options, providers=[provider])
                session.disable_fallback()
                if session.get_providers()[0] != provider:
                    continue
                session.run(
                    None,
                    {session.get_inputs()[0].name: np.zeros((1, 3, 112, 112), dtype=np.float32)},
                )
                self.session = session
                log.info("ArcFace active provider %s", provider)
                return
            except Exception:
                log.warning("ArcFace provider unavailable %s", provider, exc_info=True)
        raise RuntimeError("No face provider available")

    def _schedule(self) -> None:
        if not self.managed and self.session.get_providers()[0] != CPU:
            self.deadline = time.monotonic() + 600
            if self.timer is None:
                self._arm(600)

    def _arm(self, delay: float) -> None:
        self.timer = threading.Timer(delay, self._expire)
        self.timer.daemon = True
        self.timer.start()

    def _expire(self) -> None:
        with self.lock:
            if self.timer is not threading.current_thread():
                return
            remaining = self.deadline - time.monotonic()
            if remaining > 0:
                self._arm(remaining)
            else:
                self.session = self.timer = None

    def close(self) -> None:
        with self.lock:
            if self.timer:
                self.timer.cancel()
            self.session = self.timer = None

    def start(self) -> None:
        with self.lock:
            try:
                self._load()
                self._schedule()
            except (OSError, ValueError, RuntimeError):
                log.warning("Face recognition unavailable", exc_info=True)

    def embed(self, crops: list[str]) -> tuple[list[list[float]], str]:
        import numpy as np

        batch = np.stack([decode(c) for c in crops]).transpose(0, 3, 1, 2)
        inputs = np.ascontiguousarray((batch - 127.5) / 127.5)
        with self.lock:
            try:
                if self.session is None:
                    self._load()
                session = self.session
                self._schedule()
                vectors = session.run(None, {session.get_inputs()[0].name: inputs})[0]
                norms = np.linalg.norm(vectors, axis=1, keepdims=True)
                if not np.all(np.isfinite(norms) & (norms > 0)):
                    raise RuntimeError
                return (vectors / norms).tolist(), session.get_providers()[0]
            except Exception as exc:
                raise RuntimeError("FACE_ENGINE_UNAVAILABLE") from exc
