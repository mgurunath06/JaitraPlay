// JaitraPlay Remote — Windows client for the owner's laptop.
// Opens the JaitraPC dashboard (over Tailscale) in its own window, sits in the tray and
// shows Windows notifications for new alerts.
"use strict";

const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, ipcMain, shell, session } = require("electron");
const fs = require("fs");
const path = require("path");

const CONFIG = path.join(app.getPath("userData"), "config.json");
let win = null;
let tray = null;
let quitting = false;
const seen = new Set();

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { return {}; }
}
function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
}
function baseUrl() {
  const host = (readConfig().host || "").trim().replace(/\/+$/, "");
  if (!host) return null;
  return host.startsWith("http") ? host : `https://${host}`;
}

// icon.ico is copied from deploy/windows/jaitra.ico when the client is packaged.
const ICON = nativeImage.createFromPath(path.join(__dirname, "icon.ico"));

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, backgroundColor: "#0f1630", title: "JaitraPlay Remote", icon: ICON,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true },
  });
  const url = baseUrl();
  if (url) win.loadURL(url); else win.loadFile(path.join(__dirname, "setup.html"));
  win.webContents.setWindowOpenHandler(({ url: target }) => { shell.openExternal(target); return { action: "deny" }; });
  win.webContents.on("did-fail-load", (_e, code, desc) => {
    if (code === -3) return; // aborted navigation
    win.loadFile(path.join(__dirname, "setup.html"), { query: { error: `${desc} (${code}). Is Tailscale connected?` } });
  });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
}

function createTray() {
  tray = new Tray(ICON.resize({ width: 16, height: 16 }));
  tray.setToolTip("JaitraPlay Remote");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open", click: () => { win.show(); win.focus(); } },
    { label: "Change PC address…", click: () => { win.show(); win.loadFile(path.join(__dirname, "setup.html")); } },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on("click", () => { win.show(); win.focus(); });
}

async function pollAlerts() {
  const url = baseUrl();
  if (!url) return;
  try {
    const res = await session.defaultSession.fetch(`${url}/api/alerts`);
    if (!res.ok) return;
    const data = await res.json();
    for (const a of (data.recent || []).slice(0, 20).reverse()) {
      const key = `${a.t}|${a.key}`;
      if (seen.has(key)) continue;
      const fresh = seen.size > 0 && Date.now() / 1000 - a.t < 600;
      seen.add(key);
      if (fresh && Notification.isSupported()) {
        const n = new Notification({ title: "JaitraPC", body: a.subject, icon: ICON });
        n.on("click", () => { win.show(); win.focus(); });
        n.show();
      }
    }
    if (seen.size === 0) seen.add("init");
  } catch { /* offline or locked; try again later */ }
}

ipcMain.handle("set-host", (_e, host) => {
  writeConfig({ ...readConfig(), host });
  const url = baseUrl();
  if (url) win.loadURL(url);
  return true;
});
ipcMain.handle("get-host", () => readConfig().host || "");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => { if (win) { win.show(); win.focus(); } });
  app.whenReady().then(() => {
    app.setAppUserModelId("JaitraPlay Remote");
    createWindow();
    createTray();
    pollAlerts();
    setInterval(pollAlerts, 60 * 1000);
  });
  app.on("window-all-closed", (e) => e.preventDefault());
}
