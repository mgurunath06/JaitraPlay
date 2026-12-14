import { execFile, spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
export const managedCoreUrl = "http://127.0.0.1:8765";
const powershell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"];

interface Version {
  gitVersion: string | null;
  pid: number;
  ready: boolean;
  core: { reason_code: string | null };
  storage: { reason_code: string | null };
  content: { reason_code: string | null };
}

async function version(): Promise<Version | null> {
  try {
    const response = await fetch(`${managedCoreUrl}/api/v1/version`, {
      signal: AbortSignal.timeout(1000), redirect: "error",
    });
    return response.ok ? await response.json() as Version : null;
  } catch {
    return null;
  }
}

async function listenerPid() {
  const { stdout } = await run("netstat.exe", ["-ano", "-p", "TCP"], { windowsHide: true, timeout: 5000 });
  const listener = /^\s*TCP\s+(?:127\.0\.0\.1|0\.0\.0\.0):8765\s+0\.0\.0\.0:0\s+\S+\s+(\d+)\s*$/m.exec(stdout);
  return listener ? Number(listener[1]) : undefined;
}

export async function ensureCurrentCore(root: string, log: (event: string, data: Record<string, unknown>) => void) {
  const isCheckout = await access(join(root, ".git")).then(() => true, () => false);
  const expected = (isCheckout
    ? (await run("git", ["rev-parse", "HEAD"], { cwd: root, windowsHide: true, timeout: 3000 })).stdout
    : await readFile(join(root, "dist-electron", "core-version.txt"), "ascii")).trim();
  if (!/^[0-9a-f]{40}$/.test(expected)) throw new Error("Core build version is invalid");

  const script = [...powershell, "-File", join(root, "deploy", "windows", "run-core.ps1")];
  const current = await version();
  if (current?.gitVersion !== expected) {
    const python = join(root, ".venv", "Scripts", "python.exe");
    await access(python);
    const pid = await listenerPid();
    if (pid !== undefined) {
      if (current?.pid !== pid) {
        // The first upgrade can encounter a Core that predates the restart event.
        const command = "import json, psutil, sys; print(json.dumps(psutil.Process(int(sys.argv[1])).cmdline()))";
        const { stdout } = await run(python, ["-c", command, String(pid)], {
          windowsHide: true, timeout: 5000,
        });
        const [executable, mode, module] = JSON.parse(stdout) as string[];
        if (!/^pythonw?\.exe$/i.test(basename(executable ?? "")) ||
            mode !== "-m" || module !== "jaitra_core.main" || await listenerPid() !== pid) {
          throw new Error(`Could not verify the process on port 8765 (PID ${pid}) is JAITRA Core`);
        }
        log("core.startup.restart", { pid, running: "unversioned", expected });
        process.kill(pid);
      } else {
        log("core.startup.restart", { pid, running: current.gitVersion, expected });
        await run("powershell.exe", [...script, "-RestartPid", String(pid)], {
          cwd: root, windowsHide: true, timeout: 32000,
        });
      }
      const deadline = Date.now() + 15000;
      while (await listenerPid() === pid) {
        if (Date.now() >= deadline) throw new Error(`Core PID ${pid} did not release port 8765`);
        await delay(250);
      }
    }

    const launcher = spawn("powershell.exe", [...script, "-WaitForPrevious"], {
      cwd: root, detached: true, stdio: "ignore", windowsHide: true,
    });
    await new Promise<void>((resolve, reject) => {
      launcher.once("spawn", resolve);
      launcher.once("error", reject);
    });
    launcher.unref();
  }

  const deadline = Date.now() + 60000;
  let health = current?.gitVersion === expected ? current : await version();
  while (health?.gitVersion !== expected && Date.now() < deadline) {
    await delay(250);
    health = await version();
  }
  if (health?.gitVersion !== expected) throw new Error(`Core build ${expected} did not become ready`);
  if (!health.ready) {
    const issues = [health.core, health.storage, health.content].map(part => part?.reason_code).filter(Boolean);
    throw new Error(`Core build ${expected} failed readiness (${issues.join(", ") || "see core.err.log"})`);
  }
  log("core.startup.ready", { gitVersion: expected });
}
