import { execFile, spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { coreFetch } from "./coreFetch.js";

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
    const response = await coreFetch(`${managedCoreUrl}/api/v1/version`, {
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

const SHA = /^[0-9a-f]{40}$/;

/** Read the checked-out commit straight from .git (no git.exe needed; it is often not on PATH). */
export async function gitHead(root: string): Promise<string | null> {
  try {
    const head = (await readFile(join(root, ".git", "HEAD"), "utf8")).trim();
    if (SHA.test(head)) return head;
    const ref = /^ref:\s*(\S+)$/.exec(head)?.[1];
    if (!ref) return null;
    const loose = await readFile(join(root, ".git", ...ref.split("/")), "utf8").then(t => t.trim(), () => "");
    if (SHA.test(loose)) return loose;
    const packed = await readFile(join(root, ".git", "packed-refs"), "utf8").catch(() => "");
    const sha = packed.split(/\r?\n/).find(line => line.endsWith(` ${ref}`))?.split(" ")[0] ?? "";
    return SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

export async function expectedVersion(root: string): Promise<string | null> {
  const isCheckout = await access(join(root, ".git")).then(() => true, () => false);
  if (isCheckout) return gitHead(root);
  const text = await readFile(join(root, "dist-electron", "core-version.txt"), "ascii").catch(() => "");
  return SHA.test(text.trim()) ? text.trim() : null;
}

export async function ensureCurrentCore(root: string, log: (event: string, data: Record<string, unknown>) => void) {
  const expected = await expectedVersion(root);
  if (!expected) {
    // Never block the child's app on version bookkeeping: just wait for a ready Core.
    log("core.startup.version_unknown", {});
    const deadline = Date.now() + 60000;
    let health = await version();
    while (!health?.ready && Date.now() < deadline) {
      await delay(500);
      health = await version();
    }
    if (!health?.ready) throw new Error("Core did not become ready");
    return;
  }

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
