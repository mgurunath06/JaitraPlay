import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { BrowserWindow } from "electron";

export type Screen = "home" | "summary" | "menu" | "busy";
export function canSwitch(screen: Screen, idle: number) {
  return screen === "home" || screen === "summary" || (screen === "menu" && idle >= 60000);
}

interface Release { ui: string; previous: string }
export function pointer(dir: string): Release {
  try {
    const { ui, previous } = JSON.parse(readFileSync(join(dir, "current.json"), "utf8"));
    if (/^\d{17}$/.test(ui)) return { ui, previous: /^\d{17}$/.test(previous) ? previous : "" };
  } catch { /* First installation. */ }
  return { ui: "", previous: "" };
}

export function liveUpdates(window: BrowserWindow, root: string, prepare: () => Promise<void>,
  log: (event: string, data: Record<string, unknown>) => void) {
  const dir = join(root, "releases");
  const contents = window.webContents;
  const statusPath = join(dir, "status.json");
  let release = pointer(dir);
  let ready = false, switching = false, recovering = false;
  let watchdog: NodeJS.Timeout | undefined;
  let lastStatus = "", rejected = "";
  let retryAt = 0;
  const status = { runningUi: release.ui || "dist", pending: "", midActivity: false,
    lastSwitch: "", result: "starting" };
  try {
    const last = JSON.parse(readFileSync(statusPath, "utf8"));
    status.lastSwitch = last.lastSwitch || "";
    status.result = last.result || "starting";
  } catch { /* First start. */ }
  function report() {
    const text = JSON.stringify(status);
    if (text === lastStatus) return;
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(statusPath + ".tmp", text);
      renameSync(statusPath + ".tmp", statusPath);
      lastStatus = text;
    } catch (error) { log("update.status.failed", { error: String(error) }); }
  }

  async function failed(reason: string) {
    if (window.isDestroyed() || recovering || !release.ui) return;
    recovering = true;
    rejected = release.ui;
    clearTimeout(watchdog);
    switching = true;
    log("update.rollback", { reason, ...release });
    if (release.previous) {
      try {
        await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy",
          "Bypass", "-File", join(root, "deploy/windows/publish-ui.ps1"), "-Rollback",
          "-FailedVersion", release.ui], { windowsHide: true, timeout: 10000 });
      } catch (error) { log("update.rollback.failed", { error: String(error) }); }
    }
    load({ ui: release.previous, previous: "" }, true);
  }

  function load(next: Release, updated: boolean) {
    if (window.isDestroyed()) return;
    release = next;
    ready = false;
    switching = false;
    const file = next.ui ? join(dir, "ui", next.ui, "index.html") : join(root, "dist/ui/index.html");
    if (!recovering && next.ui) watchdog = setTimeout(() => void failed("boot timeout"), 15000);
    void window.loadFile(file, updated ? { hash: "updated" } : {}).catch(() => void failed("load"));
  }

  contents.on("render-process-gone", () => void failed("crash"));
  contents.ipc.on("jaitra:screen", (event, screen: Screen, idle: number) => {
    if (event.senderFrame !== contents.mainFrame || switching) return;
    if (!ready) {
      clearTimeout(watchdog);
      ready = true;
      status.runningUi = release.ui || "dist";
      if (status.pending || recovering) {
        status.lastSwitch = new Date().toISOString();
        status.result = recovering ? "rolled back" : "switched";
      } else if (!status.lastSwitch) status.result = "ready";
      recovering = false;
      status.pending = "";
    }
    status.midActivity = screen === "busy";
    report();
    if (Date.now() >= retryAt && status.pending && canSwitch(screen, idle)) contents.send("jaitra:update-ready", status.pending, screen);
  });
  contents.ipc.on("jaitra:accept", async (event, id: string) => {
    if (event.senderFrame !== contents.mainFrame || switching || !ready || !id) return;
    const next = pointer(dir);
    if (next.ui !== id || status.pending !== id) {
      contents.send("jaitra:resume");
      return;
    }
    switching = true;
    try {
      await prepare();
      load(next, true);
    } catch (error) {
      log("update.prepare.failed", { error: String(error) });
      switching = false;
      retryAt = Date.now() + 60000;
      status.result = "Core unavailable";
      contents.send("jaitra:resume");
    }
  });
  const poll = setInterval(() => {
    if (!ready || switching) return;
    const next = pointer(dir);
    if (next.ui !== rejected) rejected = "";
    status.pending = next.ui === release.ui || next.ui === rejected ? "" : next.ui;
    report();
  }, 1000);
  window.once("closed", () => {
    clearInterval(poll);
    clearTimeout(watchdog);
    status.runningUi = "";
    status.pending = "";
    status.midActivity = false;
    report();
  });
  report();
  load(release, false);
}

