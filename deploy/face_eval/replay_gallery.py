"""Read-only ArcFace checks using saved aligned crops and the running local Core."""

import base64
import io
import json
import statistics
import subprocess
import time
import urllib.request

import numpy as np
from jaitra_core import accuracy
from jaitra_core.album import limit
from jaitra_core.config.models import FaceConfig
from jaitra_core.faces import decide
from jaitra_core.identity import ArcProfile, PeopleStore
from jaitra_core.paths import data_root
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter


def variants(crop: str) -> list[str]:
    with Image.open(io.BytesIO(base64.b64decode(crop))) as image:
        face = image.convert("RGB")
    occluded = face.copy()
    ImageDraw.Draw(occluded).rectangle((0, 40, 74, 100), fill=(130, 95, 75))
    results = []
    for frame in (
        face,
        ImageEnhance.Brightness(face).enhance(.72),
        face.rotate(13),
        face.resize((82, 112)).resize((112, 112)),
        occluded,
        face.filter(ImageFilter.GaussianBlur(4)),
    ):
        encoded = io.BytesIO()
        frame.save(encoded, "JPEG", quality=94)
        results.append(base64.b64encode(encoded.getvalue()).decode())
    return results


def main() -> None:
    profiles = [p for p in PeopleStore(data_root() / "state").read() if isinstance(p, ArcProfile)]
    rows = []
    errors = 0
    durations = []
    providers = set()
    cfg = FaceConfig()
    for profile in profiles:
        imported = [v.photo for v in profile.imported or [] if v.photo]
        album = (
            [v.photo for v in profile.album.views if v.trusted and v.photo] if profile.album else []
        )
        crops = list(dict.fromkeys((profile.crops or [])[:4] + imported[:4] + album[:4]))
        print(json.dumps({
            "person": "Jaitra" if profile.id == "jaitra" else f"enrolled-{len(rows)+1}",
            "crops": len(profile.crops or []),
            "imports": len(imported),
            "trustedAlbum": len(album),
            "before": accuracy.estimate(profile, profiles, cfg, cfg.accept),
            "after": accuracy.estimate(profile, profiles, cfg, limit(profile, cfg)),
        }), flush=True)
        matches = []
        for crop in crops:
            started = time.perf_counter()
            request = urllib.request.Request(
                "http://127.0.0.1:8765/api/v1/identity/embed",
                data=json.dumps({"crops": variants(crop)}).encode(),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(request, timeout=15) as response:
                results = json.load(response)["results"]
            durations.append((time.perf_counter() - started) * 1000)
            providers.update(item["provider"] for item in results)
            errors += sum(item.get("personId") not in (None, profile.id) for item in results)
            matches.append([item.get("personId") for item in results])
        if not matches and len(profile.embeddings) > 1:
            # Legacy ArcFace enrollments can lack images. Hold each real vector out and
            # perturb it in memory. This exercises voting, not image robustness.
            stored = np.asarray(profile.embeddings)
            rng = np.random.default_rng(34)
            for index, query in enumerate(stored):
                gallery = np.delete(stored, index, axis=0)
                group = []
                for noise in (0., .1, .2, .3, .8, .9):
                    direction = rng.normal(size=query.size)
                    vector = query + noise * direction / np.linalg.norm(direction)
                    vector /= np.linalg.norm(vector)
                    scores = [(float(max(gallery @ vector)), profile.id)]
                    scores.extend(
                        (float(max(np.asarray(other.embeddings) @ vector)), other.id)
                        for other in profiles if other.id != profile.id
                    )
                    # Occlusion/blur frames deliberately supply open-set evidence to
                    # the old tracker. The new worker's quality gate skips these frames.
                    result = decide(scores, cfg)["name"] if noise < .8 else None
                    group.append(result)
                matches.append(group)
        if matches:
            rows.append({"id": profile.id, "variants": matches})
    print(json.dumps({
        "imageProbeProviders": sorted(providers),
        "batchMedianMs": statistics.median(durations) if durations else None,
        "crossIdentityAccepts": errors, "augmentedProbes": len(durations)*6,
    }), flush=True)
    subprocess.run(
        ["node", "deploy/face_eval/replay_gallery.mjs"],
        input=json.dumps(rows), text=True, check=True,
    )


if __name__ == "__main__":
    main()
