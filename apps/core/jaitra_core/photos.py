"""Local still-photo detection. Return aligned views and small skip previews."""

import base64
import contextlib
import io
import time
from datetime import datetime
from pathlib import Path
from uuid import uuid4

import numpy as np
from PIL import Image, ImageOps

from jaitra_core.identity import View


class Detector:
    def __init__(self, root: Path):
        import mediapipe as mp  # type: ignore[import-untyped]
        import pillow_heif

        pillow_heif.register_heif_opener()
        self.mp = mp
        self.detector = mp.tasks.vision.FaceDetector.create_from_model_path(
            str(root / "apps/ui/public/camera/vendor/face.tflite")
        )

    preview = ""

    def read(self, path: Path) -> tuple[list[View], list[str]]:
        self.preview = ""
        with Image.open(path, formats=["JPEG", "PNG", "WEBP", "HEIF"]) as source:
            exif = source.getexif()
            date = exif.get_ifd(34665).get(36867) or exif.get(306)
            created = time.time()
            with contextlib.suppress(ValueError, OverflowError, OSError):
                created = datetime.strptime(str(date), "%Y:%m:%d %H:%M:%S").timestamp()
            image = ImageOps.exif_transpose(source).convert("RGB")
        w, h = image.size
        # Overlapping tiles recover smaller faces in group shots.
        boxes = [(0, 0, w, h)]
        if max(w, h) > 600:
            boxes.extend(
                (x, y, x + 3 * w // 5, y + 3 * h // 5)
                for x in (0, 2 * w // 5)
                for y in (0, 2 * h // 5)
            )
        found: list[View] = []
        skipped: list[str] = []
        centres: list[tuple[float, float, float]] = []
        for x, y, r, b in boxes:
            tile = image.crop((x, y, r, b))
            tile.thumbnail((640, 640))
            frame = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=np.asarray(tile))
            for face in self.detector.detect(frame).detections:
                a, c, n = face.keypoints[:3]
                size = face.bounding_box.width * (r - x) / tile.width
                u = x + a.x * (r - x)
                v = y + a.y * (b - y)
                dx = (c.x - a.x) * (r - x)
                dy = (c.y - a.y) * (b - y)
                if any(np.hypot(u - i, v - j) < min(size, k) * 0.4 for i, j, k in centres):
                    continue
                centres.append((u, v, size))
                if size < 64 or np.hypot(dx, dy) < 20:
                    skipped.append("too small")
                    continue
                yaw = round(((n.x - a.x) * (r - x) - dx / 2) / max(1, dx) * 4)
                view = align(image, u, v, dx, dy, size, yaw, created)
                if view:
                    found.append(view)
                else:
                    skipped.append("blurry or poorly lit")
        if not centres or skipped:
            image.thumbnail((96, 96))
            data = io.BytesIO()
            image.save(data, "JPEG")
            self.preview = base64.b64encode(data.getvalue()).decode()
        return found, skipped if centres else ["no face found"]


def align(
    image: Image.Image,
    u: float,
    v: float,
    dx: float,
    dy: float,
    size: float,
    yaw: int,
    created: float,
) -> View | None:
    a, b = dx / 35.24, dy / 35.24
    aligned = image.transform(
        (112, 112),
        Image.Transform.AFFINE,
        (a, -b, u - 38.3 * a + 51.6 * b, b, a, v - 38.3 * b - 51.6 * a),
        Image.Resampling.BILINEAR,
    )
    gray = np.asarray(aligned.convert("L"), dtype=float)[18:96, 16:96]
    lap = 4 * gray[1:-1, 1:-1] - gray[2:, 1:-1] - gray[:-2, 1:-1] - gray[1:-1, 2:] - gray[1:-1, :-2]
    sharp = float(lap.var())
    if sharp < 65 or not 25 < gray.mean() < 235:
        return None
    data = io.BytesIO()
    aligned.save(data, "JPEG", quality=94)
    return View(
        id=uuid4().hex,
        photo=base64.b64encode(data.getvalue()).decode(),
        vector=[0.0] * 512,
        key=(max(-2, min(2, yaw)), 0, "neutral", 1, "photo"),
        created=created,
        quality=min(size, 200) * min(sharp, 1500),
        session="import",
        trusted=True,
    )
