// @vitest-environment node
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { readFileSync, cpSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { afterAll, expect, it, vi } from "vitest";
import { canSwitch, liveUpdates, pointer } from "../../electron/liveUpdates";

const root = mkdtempSync(join(tmpdir(), "jaitra-update-"));
const dir = join(root, "releases");
const script = join(root, "deploy/windows/publish-ui.ps1");
mkdirSync(join(root, "deploy/windows"), { recursive: true });
mkdirSync(join(root, "dist/ui/assets"), { recursive: true });
writeFileSync(join(root, "dist/ui/index.html"), '<script src="./assets/index.js"></script>');
writeFileSync(join(root, "dist/ui/assets/index.js"), "void 0");
copyFileSync(join(import.meta.dirname, "../../../../deploy/windows/publish-ui.ps1"), script);
function publish(...args: string[]) {
  execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args]);
}
afterAll(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});

it("allows only home, summary or a minute on a non-playing menu", () => {
  expect(canSwitch("home", 0)).toBe(true);
  expect(canSwitch("summary", 0)).toBe(true);
  expect(canSwitch("menu", 59999)).toBe(false);
  expect(canSwitch("menu", 60000)).toBe(true);
  expect(canSwitch("busy", 3600000)).toBe(false);
});

it("flips a real pointer, rolls back, and recovers an unresponsive renderer", async () => {
  publish("-Seed");
  const first = pointer(dir).ui;
  const second = "20200101000000000";
  cpSync(join(dir, "ui", first), join(dir, "ui", second), { recursive: true });
  writeFileSync(join(dir, "current.json"), JSON.stringify({ ui: first, previous: second }));
  publish("-Rollback");
  expect(pointer(dir)).toEqual({ ui: second, previous: first });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  const webContents = Object.assign(new EventEmitter(), { ipc: new EventEmitter() });
  const win = Object.assign(new EventEmitter(), {
    webContents, isDestroyed: () => false, loadFile: vi.fn().mockResolvedValue(undefined),
  });
  liveUpdates(win as unknown as BrowserWindow, root, async () => {}, vi.fn());
  vi.advanceTimersByTime(14999);
  expect(win.loadFile).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  vi.useRealTimers();
  await vi.waitFor(() => expect(win.loadFile).toHaveBeenCalledTimes(2), { timeout: 4000 });
  expect(pointer(dir).ui).toBe(first);
  expect(win.loadFile.mock.lastCall?.[0]).toContain(first);
  win.emit("closed");
}, 12000);

it("keeps home, summary and destination breaks distinct during rewards", () => {
  const preload = readFileSync(new URL("../../electron/preload.cts", import.meta.url), "utf8");
  const body = preload.split("const screen = () => {")[1].split("};")[0];
  const detect = new Function("document", body.replace("selector: string", "selector"));
  const screen = (selector: string) => detect({
    querySelector: (s: string) => s.startsWith("main.stage") || s.split(",").includes(selector),
  });
  expect(screen(".island:not([hidden])")).toBe("home");
  expect(screen(".destination")).toBe("menu");
  expect(screen(".park")).toBe("summary");
  expect(screen("[data-update-break]")).toBe("summary");
  expect(screen(".island-reward")).toBe("busy");
});
