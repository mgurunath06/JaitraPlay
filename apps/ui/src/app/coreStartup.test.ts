import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ensureCurrentCore, expectedVersion, gitHead } from "../../electron/coreStartup";

const { execFile, spawn, delay } = vi.hoisted(() => ({
  execFile: vi.fn(),
  spawn: vi.fn(),
  delay: vi.fn(),
}));
vi.mock("node:child_process", () => ({ execFile, spawn }));
vi.mock("node:timers/promises", () => ({ setTimeout: delay }));

const commit = "0123456789abcdef0123456789abcdef01234567";
const otherCommit = "fedcba9876543210fedcba9876543210fedcba98";
const ref = "refs/heads/windows-migration";
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "jaitra-core-startup-"));
});

afterEach(async () => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await rm(root, { recursive: true, force: true });
});

it("reads a detached HEAD", async () => {
  const git = join(root, ".git");
  await mkdir(git);
  await writeFile(join(git, "HEAD"), `${commit}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("prefers the loose ref over the packed ref", async () => {
  const git = join(root, ".git");
  await mkdir(join(git, "refs", "heads"), { recursive: true });
  await writeFile(join(git, "HEAD"), `ref: ${ref}\n`);
  await writeFile(join(git, ...ref.split("/")), `${commit}\n`);
  await writeFile(join(git, "packed-refs"), `${otherCommit} ${ref}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("reads the exact ref from packed-refs", async () => {
  const git = join(root, ".git");
  await mkdir(git);
  await writeFile(join(git, "HEAD"), `ref: ${ref}\n`);
  await writeFile(join(git, "packed-refs"),
    `# pack-refs with: peeled fully-peeled sorted\n${otherCommit} ${ref}-old\n${commit} ${ref}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("uses the packaged Core version when Git metadata is absent", async () => {
  const dist = join(root, "dist-electron");
  await mkdir(dist);
  await writeFile(join(dist, "core-version.txt"), `${commit}\n`);

  expect(await gitHead(root)).toBeNull();
  expect(await expectedVersion(root)).toBe(commit);
});

it("leaves a matching Core running across UI commits", async () => {
  const source = join(root, "apps/core/jaitra_core");
  await mkdir(source, { recursive: true });
  await writeFile(join(source, "version.py"), "");
  execFile.mockImplementation((_file, _args, _options, callback) => {
    callback(null, { stdout: "abc123" });
  });
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
    gitVersion: otherCommit, coreVersion: "abc123", ready: true,
  })));
  await ensureCurrentCore(root, vi.fn());
  expect(execFile).toHaveBeenCalledTimes(1);
  expect(spawn).not.toHaveBeenCalled();
});

async function restartFixture(taskInstalled: boolean, runsUntilReady: number, orphan = false) {
  const dist = join(root, "dist-electron");
  await mkdir(dist);
  await writeFile(join(dist, "core-version.txt"), commit);
  let now = 0;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  delay.mockImplementation(async (ms: number) => { now += ms; });

  let health: { gitVersion: string | null; pid: number; ready: boolean } | null =
    { gitVersion: null, pid: 1234, ready: true };
  const replacement = { gitVersion: commit, pid: 4321, ready: true };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(health), { status: health ? 200 : 503 }));
  const actions: string[] = [];
  let runs = 0;
  execFile.mockImplementation((file, args, _options, callback) => {
    if (file === "netstat.exe") {
      callback(null, { stdout: health ? `TCP 127.0.0.1:8765 0.0.0.0:0 LISTENING ${health.pid}` : "" });
      return;
    }
    if (file === "schtasks.exe") {
      expect(args.slice(1)).toEqual(["/TN", "\\JaitraPlay Core"]);
      actions.push(args[0]);
      if (!taskInstalled) { callback(Error("Task not found")); return; }
      if (args[0] === "/End" && !orphan) health = null;
      if (args[0] === "/Run" && ++runs === runsUntilReady) health = replacement;
    } else {
      expect(file).toBe("powershell.exe");
      expect(args.slice(-2)).toEqual(["-RestartPid", "1234"]);
      actions.push("stop");
      health = null;
    }
    callback(null, { stdout: "" });
  });
  spawn.mockImplementation(() => {
    actions.push("launch");
    health = replacement;
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });

  const log = vi.fn();
  await ensureCurrentCore(root, log);
  expect(log).toHaveBeenCalledWith("core.startup.ready", { gitVersion: commit });
  return actions;
}

it("restarts the scheduled task and stops an orphaned Core before running it", async () => {
  expect(await restartFixture(true, 1, true)).toEqual(["/Query", "/End", "stop", "/Run"]);
  expect(spawn).not.toHaveBeenCalled();
});

it("runs the scheduled task once more when the first start leaves Core down", async () => {
  expect(await restartFixture(true, 2)).toEqual(["/Query", "/End", "/Run", "/Run"]);
  expect(spawn).not.toHaveBeenCalled();
});

it("uses the direct launcher if both scheduled starts leave Core down", async () => {
  expect(await restartFixture(true, Infinity)).toEqual(["/Query", "/End", "/Run", "/Run", "launch"]);
});

it("restarts directly when the scheduled task is absent", async () => {
  expect(await restartFixture(false, Infinity)).toEqual(["/Query", "stop", "launch"]);
});
