"""Interactive local diagnostics. No remote listener or background worker."""

import argparse
import json
import subprocess
import time
import winreg
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psutil
from guardian_access import Access, identity


def probe(port, path):
    connection = HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        if response.status == 200:
            data = json.loads(response.read(1048576))
            if isinstance(data, dict):
                return data
    except (HTTPException, OSError, ValueError):
        pass
    finally:
        connection.close()
    return None


def restart_pending():
    base = r"SOFTWARE\Microsoft\Windows\CurrentVersion"
    for key in (
        r"WindowsUpdate\Auto Update\RebootRequired",
        r"Component Based Servicing\RebootPending",
    ):
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, base + "\\" + key):
                return "Yes"
        except FileNotFoundError:
            continue
        except OSError:
            return "Unknown"
    return "No"


def gpu():
    try:
        output = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=3,
            stderr=subprocess.DEVNULL,
        )
        load, temp, used, total = output.splitlines()[0].split(", ")
        return {"GPU": f"{load}%", "GPU temperature": f"{temp} °C", "VRAM": f"{used} / {total} MiB"}
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return {"GPU": "Unavailable"}


def health():
    memory = psutil.virtual_memory()
    system = {
        "CPU": f"{psutil.cpu_percent(interval=0.2)}%",
        "RAM": f"{memory.percent}% of {memory.total / 2**30:.1f} GiB",
        "Uptime": f"{(time.time() - psutil.boot_time()) / 3600:.1f} hours",
        "Restart pending": restart_pending(),
        **gpu(),
    }
    for drive in psutil.disk_partitions():
        if "fixed" in drive.opts:
            try:
                disk = psutil.disk_usage(drive.mountpoint)
                system[drive.device] = (
                    f"{disk.free / 2**30:.1f} GiB free ({100 - disk.percent:.1f}%)"
                )
            except OSError:
                system[drive.device] = "Unavailable"
    interfaces = psutil.net_if_stats()
    system["Tailscale adapter"] = (
        "Up"
        if any(stats.isup and "tailscale" in name.lower() for name, stats in interfaces.items())
        else "Down or absent"
    )
    core = probe(8765, "/api/v1/health")
    snapshot = probe(8765, "/api/v1/snapshot") if core else None
    payload = (snapshot or {}).get("payload") or {}
    camera = (core or {}).get("camera") or {}
    ollama = probe(11434, "/api/ps")
    models = (ollama or {}).get("models")
    names = (
        [str(m["name"]) for m in models if isinstance(m, dict) and "name" in m]
        if isinstance(models, list)
        else []
    )
    return {
        "PC": system,
        "App": {
            "App state": payload.get("appState", "Unknown"),
            "Camera (core)": camera.get("state", "Unknown"),
            "JaitraPlay": "Unreachable"
            if core is None
            else "Ready"
            if core.get("ready")
            else "Starting or degraded",
            "Ollama": "Unreachable" if ollama is None else "Online",
            "Loaded models": ", ".join(names) or ("None" if models == [] else "Unknown"),
        },
    }


class Dashboard(BaseHTTPRequestHandler):
    def do_GET(self):
        access = getattr(self.server, "access", None)
        peer = self.client_address[0]
        if access:
            user = identity(peer, self.headers, access.allowed)
            if not user:
                self.send_error(403)
                return
            if self.path not in ("/", "/api/health"):
                self.send_error(404)
                return
            status = access.verify(user, self.headers.get("Authorization"), self.path)
            if status != 200:
                self.send_response(status)
                if status == 401:
                    self.send_header("WWW-Authenticate", 'Basic realm="Guardian"')
                self.end_headers()
                return
        elif (
            peer != "127.0.0.1"
            or self.headers.get("Host") != (f"127.0.0.1:{self.server.server_port}")
            or "Tailscale-User-Login" in self.headers
        ):
            self.send_error(403)
            return
        if self.path == "/api/health":
            metrics = health()
            if access:
                metrics["Sessions"] = access.recent()
            body = json.dumps(metrics).encode()
            mime = "application/json"
        elif self.path == "/":
            body = Path(__file__).with_name("web").joinpath("index.html").read_bytes()
            mime = "text/html"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--authenticated", action="store_true")
    args = parser.parse_args()
    port = 8788 if args.authenticated else 8787
    with ThreadingHTTPServer(("127.0.0.1", port), Dashboard) as server:
        server.access = Access() if args.authenticated else None
        print(f"Guardian listening on loopback port {port} (Ctrl+C to stop)")
        server.serve_forever()
