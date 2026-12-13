"""AT&T Database of Faces, 20 enrolled subjects and 20 held-out impostors."""

import base64
import hashlib
import io
import time
import urllib.request
import zipfile

import numpy as np
from jaitra_core.config.models import FaceConfig
from jaitra_core.faces import CPU, PROVIDERS, FaceEngine, decide
from jaitra_core.paths import data_root
from PIL import Image

URL = "https://www.cl.cam.ac.uk/Research/DTG/attarchive/pub/data/att_faces.zip"


def main():
    with urllib.request.urlopen(URL, timeout=60) as response:
        data = response.read()
    if (
        hashlib.sha256(data).hexdigest()
        != "509d763bd2276aa054d260d7f1000e8be212738134f2f83d8ff13bc2adf1c8ec"
    ):
        raise ValueError("Unexpected AT&T archive")
    crops = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for subject in range(1, 41):
            for index in range(1, 11):
                raw = archive.read(f"s{subject}/{index}.pgm")
                with Image.open(io.BytesIO(raw)) as face:
                    output = io.BytesIO()
                    face.resize((112, 112)).save(output, "JPEG", quality=95)
                    crops.append(base64.b64encode(output.getvalue()).decode())
    for providers in (PROVIDERS, (CPU,)):
        engine = FaceEngine(data_root(), providers)
        engine.start()
        for size in (1, 5):
            engine.embed(crops[:size])
            start = time.perf_counter()
            for _ in range(20):
                _, provider = engine.embed(crops[:size])
            print(provider, size, (time.perf_counter() - start) * 1000 / (20 * size), flush=True)
        if providers == PROVIDERS:
            samples = np.array([engine.embed(crops[i : i + 5])[0] for i in range(0, 400, 5)])
            samples = samples.reshape(40, 10, 512)
            gallery = samples[:20, :5]
            correct = false = wrong = 0
            config = FaceConfig()
            for i, person in enumerate(samples):
                for vector in person[5:]:
                    scores = (gallery @ vector).max(axis=1)
                    name = decide([(float(s), str(j)) for j, s in enumerate(scores)], config)[
                        "name"
                    ]
                    if i < 20:
                        correct += name == str(i)
                        wrong += name is not None and name != str(i)
                    else:
                        false += name is not None
            print(config, "true", correct, "/100 wrong", wrong, "false", false, "/100", flush=True)
        engine.close()


if __name__ == "__main__":
    main()
