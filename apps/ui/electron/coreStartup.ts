import { execFile, spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
export const managedCoreUrl = "http://127.0.0.1:8765";
const powershell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"];
const taskName = "\\JaitraPlay Core";
const taskStartWait = 15000;
type Log = (event: string, data: Record<string, unknown>) => void;

interface Version {
  coreVersion?: string;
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

async function waitForVersion(milliseconds: number, accept: (health: Version | null) => boolean) {
  const deadline = Date.now() + milliseconds;
  let health = await version();
  while (!accept(health) && Date.now() < deadline) {
    await delay(250);
    health = await version();
  }
  return health;
}

async function scheduledTask(action: "/Query" | "/End" | "/Run", log: Log) {
  try {
    await run("schtasks.exe", [action, "/TN", taskName], { windowsHide: true, timeout: 5000 });
    if (action !== "/Query") log("core.startup.task", { action });
    return true;
  } catch (error) {
    if (action !== "/Query") log("core.startup.task_failed", { action, error: String(error) });
    return false;
  }
}

async function verifyCore(root: string, current: Version | null, pid: number) {
  if (current?.pid !== pid) {
    const python = join(root, ".venv", "Scripts", "python.exe");
    const command = "import json, psutil, sys; print(json.dumps(psutil.Process(int(sys.argv[1])).cmdline()))";
    const { stdout } = await run(python, ["-c", command, String(pid)], { windowsHide: true, timeout: 5000 });
    const [executable, mode, module] = JSON.parse(stdout) as string[];
    if (!/^pythonw?\.exe$/i.test(basename(executable ?? "")) || mode !== "-m" || module !== "jaitra_core.main") {
      throw new Error(`Could not verify the process on port 8765 (PID ${pid}) is JAITRA Core`);
    }
  }
}

async function stopCore(root: string, script: string[], pid: number, log: Log) {
  // Task Scheduler can stop PowerShell and leave its Python child running.
  if (await listenerPid() !== pid) return;
  try {
    await run("powershell.exe", [...script, "-RestartPid", String(pid)], {
      cwd: root, windowsHide: true, timeout: 32000,
    });
  } catch (error) {
    log("core.startup.shutdown_failed", { pid, error: String(error) });
    // Older Core builds may have no restart event.
    if (await listenerPid() === pid) process.kill(pid);
  }
  const deadline = Date.now() + 15000;
  while (await listenerPid() === pid) {
    if (Date.now() >= deadline) throw new Error(`Core PID ${pid} did not release port 8765`);
    await delay(250);
  }
}

async function launchCore(root: string, script: string[], log: Log) {
  log("core.startup.launcher", {});
  const launcher = spawn("powershell.exe", [...script, "-WaitForPrevious"], {
    cwd: root, detached: true, stdio: "ignore", windowsHide: true,
  });
  await new Promise<void>((resolve, reject) => {
    launcher.once("spawn", resolve);
    launcher.once("error", reject);
  });
  launcher.unref();
}

export async function ensureCurrentCore(root: string, log: Log) {
  // Compare only Core sources. Legacy installations still use T-037's commit check.
  const source = join(root, "apps", "core", "jaitra_core", "version.py");
  const digest = await access(source).then(async () => {
    const { stdout } = await run(join(root, ".venv", "Scripts", "python.exe"), [source],
      { windowsHide: true, timeout: 10000 });
    return stdout.trim();
  }, () => "");
  const expected = digest || await expectedVersion(root);
  const running = (info: Version | null) => digest ? info?.coreVersion : info?.gitVersion;
  const ready = (health: Version | null) => !!health?.ready && (!expected || running(health) === expected);
  if (!expected) {
    log("core.startup.version_unknown", {});
    if (!ready(await waitForVersion(60000, ready))) throw new Error("Core did not become ready");
    return;
  }

  const script = [...powershell, "-File", join(root, "deploy", "windows", "run-core.ps1")];
  let health = await version();
  if (running(health) !== expected) {
    const hasTask = await scheduledTask("/Query", log);
    const pid = await listenerPid();
    if (pid !== undefined) await verifyCore(root, health, pid);
    if (pid !== undefined) log("core.startup.restart", { pid, running: running(health) ?? null, expected });
    if (hasTask) await scheduledTask("/End", log);
    if (pid !== undefined) {
      await stopCore(root, script, pid, log).catch((error: unknown) => {
        log("core.startup.stop_failed", { pid, error: String(error) });
      });
    }

    if (hasTask) {
      await scheduledTask("/Run", log);
      health = await waitForVersion(taskStartWait, info => info !== null);
      if (!health) {
        log("core.startup.task_retry", {});
        await scheduledTask("/Run", log);
        health = await waitForVersion(taskStartWait, info => info !== null);
      }
    }
    if (!hasTask || !health) await launchCore(root, script, log);
  }

  if (!ready(health)) health = await waitForVersion(60000, ready);
  if (!health || running(health) !== expected) throw new Error(`Core build ${expected} did not become ready`);
  if (!health.ready) {
    const issues = [health.core, health.storage, health.content].map(part => part?.reason_code).filter(Boolean);
    throw new Error(`Core build ${expected} failed readiness (${issues.join(", ") || "see core.err.log"})`);
  }
  log("core.startup.ready", digest ? { coreVersion: expected } : { gitVersion: expected });
}
