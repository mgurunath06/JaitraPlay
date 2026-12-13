"""Download the official English Vosk model. Run from any directory with Python 3."""

import os
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

root = Path(os.environ["LOCALAPPDATA"]) / "JaitraPlay"
model_name = "vosk-model-small-en-us-0.15"
target = root / "models" / model_name
if (target / "am/final.mdl").is_file():
    print(f"Model already installed: {target}")
elif target.exists():
    raise SystemExit(f"Incomplete model at {target}. Move it aside before retrying.")
else:
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        archive = Path(temp) / "model.zip"
        print("Downloading the official English speech model (about 40 MB)...", flush=True)
        with (
            urllib.request.urlopen(
                f"https://alphacephei.com/vosk/models/{model_name}.zip", timeout=60
            ) as response,
            archive.open("wb") as output,
        ):
            shutil.copyfileobj(response, output)
        unpack = Path(temp) / "unpacked"
        with zipfile.ZipFile(archive) as bundle:
            for member in bundle.infolist():
                if not (unpack / member.filename).resolve().is_relative_to(unpack.resolve()):
                    raise ValueError("Unsafe model archive")
            bundle.extractall(unpack)
        if not (unpack / model_name / "am/final.mdl").is_file():
            raise ValueError("Missing acoustic model")
        shutil.move(str(unpack / model_name), target)
        print(f"Installed: {target}")
print("To opt in, enable voice in config.yaml, and restart the core.")
