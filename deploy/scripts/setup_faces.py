"""Run from repository root with uv run deploy/scripts/setup_faces.py."""

import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

from jaitra_core.faces import MODEL as MODEL_PATH
from jaitra_core.faces import verify
from jaitra_core.paths import data_root

MODEL = data_root() / MODEL_PATH

URL = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip"


def main() -> None:
    if not MODEL.exists():
        MODEL.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=MODEL.parent) as folder:
            archive, _ = urllib.request.urlretrieve(URL, folder + "/buffalo_l.zip")
            with zipfile.ZipFile(archive) as bundle:
                candidate = Path(folder) / MODEL.name
                with bundle.open(MODEL.name) as source, candidate.open("wb") as target:
                    shutil.copyfileobj(source, target)
                verify(candidate)
                candidate.replace(MODEL)
    verify(MODEL)
    print("Verified", MODEL)


if __name__ == "__main__":
    main()
