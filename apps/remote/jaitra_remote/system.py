"""PC health and background administration. Nothing here touches the screen."""

from __future__ import annotations

import asyncio
import os
import shutil
import time
from pathlib import Path
from typing import Any

import psutil

from .shell import CommandError, ps, ps_json, quote, run

# ------------------------------------------------------------------ health


async def gpu() -> dict[str, Any] | None:
    exe = shutil.which("nvidia-smi") or r"C:\Windows\System32\nvidia-smi.exe"
    if not os.path.exists(exe) and not shutil.which("nvidia-smi"):
        return None
    try:
        code, out, _ = await run([exe, "--query-gpu=name,utilization.gpu,temperature.gpu,"
                                  "memory.used,memory.total,power.draw",
                                  "--format=csv,noheader,nounits"], timeout=10)
    except (CommandError, OSError):
        return None
    if code != 0 or not out.strip():
        return None
    parts = [p.strip() for p in out.strip().splitlines()[0].split(",")]

    def num(value: str) -> float | None:
        try:
            return float(value)
        except ValueError:
            return None

    return {"name": parts[0], "util": num(parts[1]), "temp": num(parts[2]),
            "mem_used": num(parts[3]), "mem_total": num(parts[4]), "power_w": num(parts[5])}


def disks() -> list[dict[str, Any]]:
    out = []
    for part in psutil.disk_partitions(all=False):
        if "cdrom" in part.opts or not part.fstype:
            continue
        try:
            use = psutil.disk_usage(part.mountpoint)
        except OSError:
            continue
        out.append({"mount": part.mountpoint, "total": use.total, "free": use.free,
                    "pct_free": round(100 * use.free / use.total, 1) if use.total else 0})
    return out


async def pending_reboot() -> bool:
    if os.name != "nt":
        return False
    script = (
        "$k=@('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending',"
        "'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired');"
        "[bool]($k | Where-Object { Test-Path $_ })"
    )
    try:
        return (await ps(script, timeout=20)).strip().lower() == "true"
    except CommandError:
        return False


async def cpu_temp() -> float | None:
    if os.name != "nt":
        return None
    try:
        out = await ps("(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature "
                       "-ErrorAction Stop | Select-Object -First 1).CurrentTemperature", timeout=15)
        return round(float(out.strip()) / 10 - 273.15, 1)
    except (CommandError, ValueError):
        return None


async def health() -> dict[str, Any]:
    vm = psutil.virtual_memory()
    boot = psutil.boot_time()
    g, reboot, ct = await asyncio.gather(gpu(), pending_reboot(), cpu_temp())
    users = [{"name": u.name, "since": u.started} for u in psutil.users()]
    return {
        "time": time.time(),
        "hostname": os.environ.get("COMPUTERNAME") or os.uname().nodename,
        "cpu_pct": psutil.cpu_percent(interval=0.3),
        "cpu_count": psutil.cpu_count(),
        "cpu_temp": ct,
        "mem_pct": vm.percent, "mem_used": vm.used, "mem_total": vm.total,
        "disks": disks(),
        "gpu": g,
        "uptime_s": int(time.time() - boot),
        "boot_time": boot,
        "pending_reboot": reboot,
        "users": users,
        "processes": len(psutil.pids()),
    }


# ------------------------------------------------------------------ processes


def processes() -> list[dict[str, Any]]:
    rows = []
    for p in psutil.process_iter(["pid", "name", "username", "memory_info", "cpu_percent",
                                  "exe", "create_time", "nice"]):
        info = p.info
        mem = info.get("memory_info")
        rows.append({"pid": info["pid"], "name": info.get("name") or "",
                     "user": info.get("username") or "", "mem": mem.rss if mem else 0,
                     "cpu": info.get("cpu_percent") or 0.0, "exe": info.get("exe") or "",
                     "started": info.get("create_time") or 0, "priority": info.get("nice")})
    rows.sort(key=lambda r: r["mem"], reverse=True)
    return rows


def kill(pid: int, tree: bool = False) -> dict[str, Any]:
    proc = psutil.Process(pid)
    name = proc.name()
    targets = (proc.children(recursive=True) if tree else []) + [proc]
    for item in targets:
        try:
            item.kill()
        except psutil.NoSuchProcess:
            pass
    return {"killed": pid, "name": name, "count": len(targets)}


PRIORITIES = {"idle": 0x40, "below": 0x4000, "normal": 0x20, "above": 0x8000, "high": 0x80}


def set_priority(pid: int, level: str) -> dict[str, Any]:
    proc = psutil.Process(pid)
    proc.nice(PRIORITIES[level] if os.name == "nt" else {"idle": 19, "below": 10, "normal": 0,
                                                           "above": -5, "high": -10}[level])
    return {"pid": pid, "priority": level}


# ------------------------------------------------------------------ services and tasks


async def services() -> Any:
    return await ps_json("Get-CimInstance Win32_Service | Select-Object Name,DisplayName,State,"
                         "StartMode,StartName | Sort-Object DisplayName", timeout=60)


async def service_action(name: str, action: str) -> str:
    cmd = {"start": "Start-Service", "stop": "Stop-Service -Force", "restart": "Restart-Service -Force"}
    if action in cmd:
        await ps(f"{cmd[action]} -Name {quote(name)}", timeout=90)
    elif action in ("automatic", "manual", "disabled"):
        await ps(f"Set-Service -Name {quote(name)} -StartupType {action.capitalize()}", timeout=30)
    else:
        raise ValueError(action)
    return f"{action} {name}: ok"


async def tasks() -> Any:
    return await ps_json(
        "Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft\\*' } | ForEach-Object {"
        " $i = $_ | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue;"
        " [pscustomobject]@{Name=$_.TaskName;Path=$_.TaskPath;State=[string]$_.State;"
        " LastRun=[string]$i.LastRunTime;LastResult=$i.LastTaskResult;NextRun=[string]$i.NextRunTime} }",
        timeout=90)


async def task_action(path: str, name: str, action: str) -> str:
    verbs = {"run": "Start-ScheduledTask", "end": "Stop-ScheduledTask",
             "enable": "Enable-ScheduledTask", "disable": "Disable-ScheduledTask"}
    await ps(f"{verbs[action]} -TaskPath {quote(path)} -TaskName {quote(name)} | Out-Null", timeout=60)
    return f"{action} {name}: ok"


# ------------------------------------------------------------------ Windows Update

_UPDATE_SEARCH = (
    "$s=New-Object -ComObject Microsoft.Update.Session;$q=$s.CreateUpdateSearcher();"
    "$r=$q.Search('IsInstalled=0 and IsHidden=0');"
)


async def updates_available() -> Any:
    return await ps_json(
        _UPDATE_SEARCH + "foreach($u in $r.Updates){[pscustomobject]@{Title=$u.Title;"
        "SizeMB=[math]::Round($u.MaxDownloadSize/1MB,1);Reboot=[bool]$u.RebootRequired;"
        "Downloaded=[bool]$u.IsDownloaded;Category=($u.Categories|Select-Object -First 1).Name}}",
        timeout=600)


async def updates_install() -> Any:
    script = (
        _UPDATE_SEARCH +
        "if($r.Updates.Count -eq 0){return [pscustomobject]@{Installed=0;RebootRequired=$false}};"
        "$c=New-Object -ComObject Microsoft.Update.UpdateColl;"
        "foreach($u in $r.Updates){if(-not $u.EulaAccepted){$u.AcceptEula()};[void]$c.Add($u)};"
        "$d=$s.CreateUpdateDownloader();$d.Updates=$c;[void]$d.Download();"
        "$i=$s.CreateUpdateInstaller();$i.Updates=$c;$res=$i.Install();"
        "[pscustomobject]@{Installed=$c.Count;Result=[int]$res.ResultCode;"
        "RebootRequired=[bool]$res.RebootRequired}"
    )
    return await ps_json(script, timeout=3 * 3600)


async def update_history() -> Any:
    return await ps_json(
        "$s=New-Object -ComObject Microsoft.Update.Session;$q=$s.CreateUpdateSearcher();"
        "$n=[math]::Min(40,$q.GetTotalHistoryCount());"
        "if($n -gt 0){$q.QueryHistory(0,$n)|ForEach-Object{[pscustomobject]@{"
        "Date=[string]$_.Date;Title=$_.Title;Result=[int]$_.ResultCode}}}", timeout=120)


async def pause_updates(days: int) -> str:
    days = max(0, min(int(days), 35))
    key = "HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings"
    if days == 0:
        await ps(f"foreach($n in 'PauseUpdatesExpiryTime','PauseFeatureUpdatesEndTime',"
                 f"'PauseQualityUpdatesEndTime'){{Remove-ItemProperty -Path '{key}' -Name $n "
                 "-ErrorAction SilentlyContinue}", timeout=30)
        return "Updates resumed"
    await ps(
        f"$e=(Get-Date).ToUniversalTime().AddDays({days}).ToString('yyyy-MM-ddTHH:mm:ssZ');"
        f"$b=(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ');"
        f"New-Item -Path '{key}' -Force | Out-Null;"
        f"foreach($n in 'PauseUpdatesExpiryTime','PauseFeatureUpdatesEndTime','PauseQualityUpdatesEndTime')"
        f"{{Set-ItemProperty -Path '{key}' -Name $n -Value $e}};"
        f"foreach($n in 'PauseFeatureUpdatesStartTime','PauseQualityUpdatesStartTime')"
        f"{{Set-ItemProperty -Path '{key}' -Name $n -Value $b}}", timeout=30)
    return f"Updates paused for {days} days"


# ------------------------------------------------------------------ power


async def power(action: str, minutes: int = 0) -> str:
    seconds = max(0, int(minutes) * 60)
    exe = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "shutdown.exe")
    args = {"restart": [exe, "/r", "/f", "/t", str(seconds), "/d", "p:0:0"],
            "shutdown": [exe, "/s", "/f", "/t", str(seconds), "/d", "p:0:0"],
            "cancel": [exe, "/a"]}[action]
    code, out, err = await run(args, timeout=20)
    if code != 0 and action != "cancel":
        raise CommandError(err or out)
    return f"{action} scheduled in {minutes} min" if action != "cancel" else "Pending restart cancelled"


async def power_plan() -> Any:
    out = await ps("powercfg /getactivescheme; powercfg /q SCHEME_CURRENT SUB_SLEEP STANDBYIDLE", timeout=20)
    return {"text": out}


async def no_sleep() -> str:
    await ps("powercfg /change standby-timeout-ac 0; powercfg /change hibernate-timeout-ac 0;"
             "powercfg /change disk-timeout-ac 0", timeout=30)
    return "Sleep and hibernate disabled on AC power"


# ------------------------------------------------------------------ events, defender, network


async def events(hours: int = 24, level: int = 3) -> Any:
    levels = ",".join(str(i) for i in range(1, max(1, min(level, 4)) + 1))
    return await ps_json(
        f"Get-WinEvent -FilterHashtable @{{LogName='System','Application';Level={levels};"
        f"StartTime=(Get-Date).AddHours(-{int(hours)})}} -MaxEvents 300 -ErrorAction SilentlyContinue |"
        " ForEach-Object {[pscustomobject]@{Time=$_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss');"
        "Level=$_.LevelDisplayName;Log=$_.LogName;Source=$_.ProviderName;Id=$_.Id;"
        "Message=($_.Message -split \"`n\")[0]}}", timeout=120)


async def defender() -> Any:
    return await ps_json(
        "Get-MpComputerStatus | Select-Object AMServiceEnabled,AntivirusEnabled,RealTimeProtectionEnabled,"
        "@{n='SignatureAge';e={$_.AntivirusSignatureAge}},@{n='LastQuickScan';e={[string]$_.QuickScanEndTime}},"
        "@{n='LastFullScan';e={[string]$_.FullScanEndTime}}", timeout=60)


async def defender_threats() -> Any:
    return await ps_json(
        "Get-MpThreatDetection | Select-Object -First 30 @{n='Time';e={[string]$_.InitialDetectionTime}},"
        "ThreatID,ActionSuccess,@{n='Resources';e={$_.Resources -join '; '}}", timeout=60)


async def defender_action(action: str) -> str:
    script = {"update": "Update-MpSignature",
              "quick": "Start-Job -ScriptBlock { Start-MpScan -ScanType QuickScan } | Out-Null",
              "full": "Start-Job -ScriptBlock { Start-MpScan -ScanType FullScan } | Out-Null"}[action]
    await ps(script, timeout=600)
    return f"Defender {action} started"


async def network() -> Any:
    adapters = await ps_json(
        "Get-NetAdapter | Where-Object Status -ne 'Not Present' | ForEach-Object {"
        " $ip=(Get-NetIPAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4"
        " -ErrorAction SilentlyContinue).IPAddress;"
        " [pscustomobject]@{Name=$_.Name;Desc=$_.InterfaceDescription;Status=[string]$_.Status;"
        " Speed=$_.LinkSpeed;IP=($ip -join ', ')}}", timeout=60)
    wifi = ""
    try:
        _, wifi, _ = await run(["netsh", "wlan", "show", "interfaces"], timeout=15)
    except (CommandError, OSError):
        pass
    return {"adapters": adapters, "wifi": wifi, "tailscale": await tailscale_status()}


def tailscale_exe() -> str:
    for path in (r"C:\Program Files\Tailscale\tailscale.exe", shutil.which("tailscale") or ""):
        if path and os.path.exists(path):
            return path
    return "tailscale"


async def tailscale_status() -> Any:
    import json

    try:
        code, out, _ = await run([tailscale_exe(), "status", "--json"], timeout=15)
        if code != 0:
            return None
        data = json.loads(out)
        me = data.get("Self", {})
        peers = [{"name": p.get("HostName"), "dns": p.get("DNSName"), "os": p.get("OS"),
                  "online": p.get("Online"), "ip": (p.get("TailscaleIPs") or [""])[0],
                  "relay": p.get("Relay"), "direct": bool(p.get("CurAddr"))}
                 for p in (data.get("Peer") or {}).values()]
        return {"state": data.get("BackendState"), "dns": me.get("DNSName"),
                "ip": (me.get("TailscaleIPs") or [""])[0], "key_expiry": me.get("KeyExpiry"),
                "peers": peers}
    except (CommandError, OSError, ValueError):
        return None


async def ping(host: str) -> str:
    if not host.replace(".", "").replace("-", "").isalnum():
        raise ValueError("bad host")
    _, out, err = await run(["ping", "-n", "4", host] if os.name == "nt" else ["ping", "-c", "4", host],
                            timeout=30)
    return out or err


# ------------------------------------------------------------------ apps (winget as SYSTEM)


def winget_exe() -> str | None:
    found = shutil.which("winget")
    if found:
        return found
    base = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "WindowsApps"
    try:
        candidates = sorted(base.glob("Microsoft.DesktopAppInstaller_*_x64__8wekyb3d8bbwe/winget.exe"))
    except OSError:
        candidates = []
    return str(candidates[-1]) if candidates else None


async def installed_apps() -> Any:
    return await ps_json(
        "$p='HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',"
        "'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*';"
        "Get-ItemProperty $p -ErrorAction SilentlyContinue | Where-Object DisplayName |"
        " Sort-Object DisplayName -Unique | Select-Object DisplayName,DisplayVersion,Publisher,InstallDate",
        timeout=60)


async def winget(action: str, package: str = "") -> str:
    exe = winget_exe()
    if not exe:
        raise CommandError("winget not found on this PC")
    common = ["--accept-source-agreements", "--disable-interactivity"]
    if action == "upgrades":
        args = [exe, "upgrade", *common]
    elif action == "search":
        args = [exe, "search", package, *common]
    elif action in ("install", "upgrade", "uninstall"):
        if not package or " " in package:
            raise ValueError("give an exact winget package id")
        args = [exe, action, "--id", package, "-e", "--silent", *common]
        if action != "uninstall":
            args.append("--accept-package-agreements")
    elif action == "upgrade-all":
        args = [exe, "upgrade", "--all", "--silent", "--accept-package-agreements", *common]
    else:
        raise ValueError(action)
    _, out, err = await run(args, timeout=3600)
    return (out + ("\n" + err if err.strip() else "")).strip()


# ------------------------------------------------------------------ storage


def folder_sizes(path: str, time_budget: float = 20.0) -> list[dict[str, Any]]:
    root = Path(path)
    deadline = time.time() + time_budget
    rows = []
    for child in root.iterdir():
        size = 0
        partial = False
        try:
            if child.is_file():
                size = child.stat().st_size
            else:
                for dirpath, _, files in os.walk(child):
                    for name in files:
                        try:
                            size += os.path.getsize(os.path.join(dirpath, name))
                        except OSError:
                            pass
                    if time.time() > deadline:
                        partial = True
                        break
        except OSError:
            continue
        rows.append({"name": child.name, "size": size, "dir": child.is_dir(), "partial": partial})
    rows.sort(key=lambda r: r["size"], reverse=True)
    return rows


async def clean_temp() -> str:
    out = await ps(
        "$t=@($env:TEMP,\"$env:SystemRoot\\Temp\");$n=0;$b=0;"
        "foreach($d in $t){Get-ChildItem $d -Recurse -Force -File -ErrorAction SilentlyContinue |"
        " Where-Object {$_.LastWriteTime -lt (Get-Date).AddDays(-2)} | ForEach-Object {"
        " try{$s=$_.Length;Remove-Item $_.FullName -Force -ErrorAction Stop;$n++;$b+=$s}catch{} }};"
        "\"Removed $n files, $([math]::Round($b/1MB,1)) MB\"", timeout=600)
    return out.strip()
