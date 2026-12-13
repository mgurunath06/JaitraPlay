"""Run after npm run setup:camera. Uses an isolated gallery and an in-memory AT&T portrait.

--hands adds three MediaPipe fixtures and 21 paced holds to the throughput test.
--burst=thumb_up (or victory, pointing_up) measures one short hold without embedding.
--cpu-hands forces the hand fallback for either hand test. Use Node 24 for TypeScript.
"""

import hashlib
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import urllib.request
import zipfile
from pathlib import Path
from types import SimpleNamespace

import uvicorn
from core_check import URL
from fastapi import FastAPI, Request, Response
from fastapi.staticfiles import StaticFiles
from jaitra_core.api.recognition import recognition_router
from jaitra_core.config.models import FaceConfig
from jaitra_core.faces import FaceEngine
from jaitra_core.identity import IdentityStore, PeopleStore
from jaitra_core.paths import data_root
from PIL import Image


def run(root: Path) -> None:
    with urllib.request.urlopen(URL, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != (
        "509d763bd2276aa054d260d7f1000e8be212738134f2f83d8ff13bc2adf1c8ec"
    ):
        raise ValueError("Unexpected AT&T archive")
    portrait = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        Image.open(io.BytesIO(archive.read("s1/1.pgm"))).save(portrait, "PNG")
    engine = FaceEngine(data_root())
    engine.start()
    runtime = SimpleNamespace(
        faces=engine,
        people=PeopleStore(root),
        identity=IdentityStore(root),
        config=SimpleNamespace(face=FaceConfig()),
    )
    app = FastAPI()
    app.include_router(recognition_router(runtime))
    app.mount("/camera", StaticFiles(directory="apps/ui/public/camera"))
    done = threading.Event()
    result = {}
    short = "--short" in sys.argv
    fixture = ""

    burst = next((arg.split("=")[1] for arg in sys.argv if arg.startswith("--burst=")), "")
    if burst and burst not in ("thumb_up", "victory", "pointing_up"):
        raise ValueError("Unknown fixture")
    if "--hands" in sys.argv or burst:
        source = Path("apps/ui/src/camera/gestures.ts")
        module = subprocess.check_output(
            ["node", "-e", "process.stdout.write(require('node:module').stripTypeScriptTypes("
             "require('fs').readFileSync(0,'utf8')))"], input=source.read_bytes()
        )
        images = {}
        for sign in ("thumb_up", "victory", "pointing_up"):
            if burst and burst != sign:
                continue
            with urllib.request.urlopen(
                f"https://storage.googleapis.com/mediapipe-assets/{sign}.jpg", timeout=30
            ) as response:
                images[sign] = response.read()

        @app.get("/gestures.js")
        def gestures():
            return Response(module, media_type="text/javascript")

        @app.get("/hand/{sign}")
        def hand(sign: str):
            return Response(images[sign], media_type="image/jpeg")

    @app.post("/fixture")
    async def receive(request: Request):
        nonlocal fixture
        fixture = (await request.body()).decode()
        return {}

    @app.get("/")
    def page():
        return Response(
            Path(__file__).with_name("camera_check.html").read_bytes(), media_type="text/html"
        )

    @app.get("/portrait")
    def image():
        return Response(
            portrait.getvalue(), media_type="image/png", headers={"Cache-Control": "no-store"}
        )

    @app.post("/done")
    def finish(metrics: dict):
        result.update(metrics)
        done.set()
        return {}

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        while not server.started:
            if done.wait(0.05):
                return
        browser = subprocess.Popen(
            [
                os.environ.get(
                    "JAITRA_CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe"
                ),
                "--headless",
                "--enable-gpu",
                "--use-angle=d3d11",
                "--in-process-gpu",
                "--single-process",
                "--no-first-run",
                "--disable-background-networking",
                "--enable-logging=stderr",
                f"--user-data-dir={root / 'chrome'}",
                f"http://127.0.0.1:{port}/?short={int(short)}&hands={int('--hands' in sys.argv)}"
                f"&burst={burst}&cpu={int('--cpu-hands' in sys.argv)}",
            ]
        )
        try:
            for _ in range(150):
                if done.wait(1):
                    break
                if browser.poll() is not None:
                    raise RuntimeError(f"Headless Chrome exited with {browser.returncode}")
            else:
                raise TimeoutError("Worker benchmark timed out")
            if "error" in result:
                raise RuntimeError(result["error"])
            boxes = result.pop("replay")
            print(result, flush=True)
            if short and not burst:
                subprocess.run(
                    ["node", str(Path(__file__).with_name("camera_replay.mjs"))],
                    input=json.dumps(dict(boxes=boxes, crop=fixture, port=port)),
                    text=True,
                    check=True,
                )
        finally:
            browser.terminate()
            browser.wait()
            server.should_exit = True
            thread.join(3)
            engine.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        run(Path(folder))
