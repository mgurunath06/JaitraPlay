import { liveUpdates } from "./liveUpdates.js";
import { gallery } from "./gallery.js";
import { restoreBounds } from "./bounds.js";
import { ensureCurrentCore, managedCoreUrl } from "./coreStartup.js";
import { coreFetch } from "./coreFetch.js";
import { app, BrowserWindow, dialog, ipcMain, screen, session } from "electron";
import { cp } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

interface QuestionRequest {
  previousPrompt: string | null;
  neededHint: boolean;
  recentPrompts: string[];
}
interface TranscriptionRequest { audio: string; sampleRate: number; phrases?: string[] }

const directory = fileURLToPath(new URL(".", import.meta.url));
const coreUrl = process.env.JAITRA_CORE_URL ?? managedCoreUrl;
const developmentUrl = process.env.JAITRA_UI_DEV_URL;
let mainWindow: BrowserWindow | null = null;
let coreStartup: Promise<void | Error> | undefined;
const coreLifetime = new AbortController();
let retryingRequests = 0;

function reportCoreRetry(retrying: boolean) {
  retryingRequests += retrying ? 1 : -1;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("jaitra:core-retry", retryingRequests > 0);
  }
}

function trace(event: string, data: Record<string, unknown> = {}) {
  const record = JSON.stringify({ ts: new Date().toISOString(), component: "electron", event, ...data });
  try {
    const root = process.env.JAITRA_RUN_LOG_DIR ?? join(process.env.LOCALAPPDATA!, "JaitraPlay", "logs");
    mkdirSync(root, { recursive: true });
    const path = join(root, "diagnostics.jsonl");
    try { if (statSync(path).size > 2 * 1024 * 1024) renameSync(path, `${path}.1`); } catch { /* First event. */ }
    appendFileSync(path, record + "\n");
  } catch { console.error("JAITRA_DIAGNOSTIC_WRITE_FAILED"); }
}

function gestureLog(data: Record<string, unknown>) {
  const root = process.env.JAITRA_RUN_LOG_DIR;
  if (!root) return;
  try {
    mkdirSync(root, { recursive: true });
    const path = join(root, "gestures.jsonl");
    const line = JSON.stringify({ ts: new Date().toISOString(), ...data }) + "\n";
    const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
    if (size + Buffer.byteLength(line) <= 2 * 1024 * 1024) appendFileSync(path, line);
  } catch { console.error("JAITRA_GESTURE_WRITE_FAILED"); }
}

function coreEndpoint(path: string): string {
  const url = new URL(path, coreUrl);
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
    throw new Error("JAITRA Core URL must be loopback-only");
  }
  return url.toString();
}

const progressWrites = new Set<Promise<unknown>>();
function coreRequest(path: string, init?: RequestInit, timeout?: number, faceRequest?: boolean) {
  const request = performRequest(path, init, timeout, faceRequest);
  if (init?.method === "POST" && /^\/api\/v1\/(stickers|learning|tuning)/.test(path)) {
    progressWrites.add(request);
    const done = () => progressWrites.delete(request);
    void request.then(done, done);
  }
  return request;
}

async function performRequest(
  path: string,
  init?: RequestInit,
  timeoutMilliseconds = 2000,
  faceRequest = false,
): Promise<unknown> {
  const requestId = randomUUID();
  const started = Date.now();
  const route = path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id");
  trace("api.start", { requestId, route });
  try {
    const startupError = await coreStartup;
    if (startupError) throw startupError;
    const response = await coreFetch(coreEndpoint(path), {
      ...init,
      headers: { ...init?.headers, "X-Request-ID": requestId },
      signal: coreLifetime.signal,
    }, { attemptTimeout: timeoutMilliseconds, onRetry: reportCoreRetry }).catch((error: unknown) => {
      if (!faceRequest || !(error instanceof Error)) throw error;
      if (error.name === "TimeoutError") throw Error("CORE_TIMEOUT");
      const cause = error.cause as { code?: string } | undefined;
      if (cause?.code === "ECONNREFUSED") throw Error("CORE_NOT_RUNNING");
      throw Error("CORE_UNREACHABLE");
    });
    trace("api.finish", { requestId, route, status: response.status, durationMs: Date.now() - started });
    if (!response.ok) {
      if (faceRequest) {
        const body = await response.json().catch(() => null) as { detail?: unknown } | null;
        if (typeof body?.detail === "string" && /^[A-Z_]{4,40}$/.test(body.detail)) {
          throw Error(body.detail);
        }
      }
      throw new Error(`Core request failed: ${response.status}`);
    }
    return response.json();
  } catch (error) {
    trace("api.error", { requestId, route, error: error instanceof Error ? error.name : "UnknownError", durationMs: Date.now() - started });
    throw error;
  }
}

function validStoryId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);
}

async function coreImageRequest(path: string): Promise<string> {
  const response = await coreFetch(coreEndpoint(path), { signal: coreLifetime.signal },
    { attemptTimeout: 15000, onRetry: reportCoreRetry });
  if (!response.ok) throw new Error(`Core image request failed: ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "image/png";
  const data = Buffer.from(await response.arrayBuffer()).toString("base64");
  return `data:${contentType};base64,${data}`;
}

function installIpcHandlers(): void {
  let diagnosticWindow = Date.now(), diagnosticCount = 0;
  ipcMain.on("jaitra:diagnostic", (event, name: unknown, data: unknown) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) return;
    if (Date.now() - diagnosticWindow > 1000) { diagnosticWindow = Date.now(); diagnosticCount = 0; }
    if (++diagnosticCount > 20 || typeof name !== "string" || !/^[a-z.]{1,60}$/.test(name) || !data || typeof data !== "object") return;
    const allowed = name === "gestures"
      ? new Set(["game", "width", "height", "fps", "hands", "handPx", "handPx2", "sign", "score", "sign2", "score2", "go", "stop", "handMs", "backend", "faceBackend", "faceMs", "speeds", "fired", "lean"])
      : new Set(["source", "error", "line", "column", "sampleRate", "samples", "peak", "rms", "gain", "durationMs", "processing", "muted", "enabled", "channels", "people", "gesture", "backend", "visibility", "matched", "words", "stage", "status", "storyId", "frames", "reason"]);
    const safe: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(data).slice(0, 24)) {
      if (!allowed.has(key)) continue;
      if (typeof value === "number" && Number.isFinite(value) || typeof value === "boolean") safe[key] = value;
      else if (typeof value === "string" && /^[a-zA-Z0-9_. :/-]{0,100}$/.test(value)) safe[key] = value;
    }
    if (name === "gestures") gestureLog(safe);
    else trace(name, safe);
  });
  ipcMain.handle("jaitra:faces", (event, crops: unknown, enroll: boolean | {id:string; name:string; relationship?:string; nickname?:string|null; append?:boolean; angles?:number[]} | {verify:string} | {observation:unknown}) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Unknown sender");
    if (!Array.isArray(crops) || crops.length < 1 || crops.length > 10 ||
      crops.some(c => typeof c !== "string" || c.length > 87380)) throw new Error("Invalid crops");
    const options = enroll === true ? {id:"jaitra", name:"Jaitra"} : enroll || {};
    const id = "id" in options ? options.id : undefined;
    if (id !== undefined && (typeof id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(id))) throw Error("Invalid ID");
    const body = {...options, crops, id:undefined};
    return coreRequest("/api/v1/identity/" + (id ? `people/${id}/enroll` : "embed"), {
      method: "POST", redirect: "error", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, 15000, true);
  });
  ipcMain.handle("jaitra:people", async (event, action: unknown, payload: unknown) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Unknown sender");
    if (action === "family" && payload && typeof payload === "object" && "action" in payload) {
      let paths: string[] = [];
      if (payload.action === "preview") {
        const files = "mode" in payload && payload.mode === "files";
        const selected = await dialog.showOpenDialog(files ? {
          properties:["openFile","multiSelections"],
          filters:[{name:"Photos",extensions:["jpg","jpeg","png","heic","heif","webp"]}]
        } : {properties:["openDirectory"]});
        if (selected.canceled) return null;
        paths = selected.filePaths;
      }
      return coreRequest("/api/v1/identity/family", {
        method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...payload,paths})
      },120000);
    }
    const backups = "/api/v1/identity/backups";
    if (action === "backups") return coreRequest(backups);
    if (action === "restore" || action === "export") {
      if (typeof payload !== "string" || !/^\d{4}-\d\d-\d\d_\d{4}(-\d{6})?$/.test(payload)) throw new Error("Invalid backup");
      if (action === "restore") return coreRequest(backups + "/" + payload + "/restore", {method:"POST", redirect:"error"}, 120000);
      const folder = await dialog.showOpenDialog({properties:["openDirectory", "createDirectory"]});
      if (folder.canceled) return false;
      const source = join(process.env.LOCALAPPDATA!, "JaitraPlay", "backups", payload);
      await cp(source, join(folder.filePaths[0], "JaitraPlay-" + payload), {recursive:true, force:false, errorOnExist:true});
      return true;
    }
    if (action === "album" && payload === "learning") return coreRequest("/api/v1/identity/learning");
    if (action === "album" && payload === "accuracy") return coreRequest("/api/v1/identity/accuracy");
    if (action === "album" && typeof payload === "string" && /^[a-zA-Z0-9-]{1,64}\/album\/[a-z0-9-]{1,48}$/.test(payload)) {
      return coreRequest("/api/v1/identity/people/"+payload, {method:"POST",redirect:"error"});
    }
    if (action !== "get" && action !== "save" && action !== "rename" && action !== "delete") throw new Error("Invalid operation");
    if (action === "delete" && (typeof payload !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(payload))) throw new Error("Invalid ID");
    const body = action === "save" || action === "rename" ? JSON.stringify(payload) : undefined;
    if ((action === "save" || action === "rename") && (!body || body.length > 200000)) throw new Error("Invalid profile");
    return coreRequest(`/api/v1/identity/people${action === "delete" ? `/${payload}` : ""}`, {
      method: action === "get" ? "GET" : action === "rename" ? "PATCH" : action === "save" ? "PUT" : "DELETE",
      headers: { "Content-Type": "application/json" }, body,
    });
  });
  ipcMain.handle("jaitra:identity", (event, action: unknown, profile: unknown) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Unknown sender");
    if (action !== "get" && action !== "save" && action !== "delete") throw new Error("Invalid identity operation");
    const body = action === "save" ? JSON.stringify(profile) : undefined;
    if (action === "save" && (!body || body.length > 50000)) throw new Error("Invalid identity profile");
    return coreRequest("/api/v1/identity/jaitra", {
      method: action === "get" ? "GET" : action === "save" ? "PUT" : "DELETE",
      headers: { "Content-Type": "application/json" }, body,
    });
  });
  ipcMain.handle("jaitra:transcribe", (event, request: unknown) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error("Unknown sender");
    if (!request || typeof request !== "object") throw new Error("Invalid audio");
    const { audio, sampleRate, phrases } = request as { audio: unknown; sampleRate: unknown; phrases?: unknown };
    const normalizedSampleRate = Number(sampleRate);
    if (typeof audio !== "string" || audio.length > 1024000 || ![16000, 44100, 48000].includes(normalizedSampleRate) || (phrases !== undefined && (!Array.isArray(phrases) || phrases.length > 40 || phrases.some(phrase => typeof phrase !== "string" || phrase.length > 40)))) throw new Error("Invalid audio");
    return coreRequest("/api/v1/voice/transcribe", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio, sampleRate: normalizedSampleRate, phrases } satisfies TranscriptionRequest),
    }, 30000);
  });
  ipcMain.handle("jaitra:fullscreen", (event, value: unknown) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error("Unknown sender");
    if (typeof value === "boolean") mainWindow.setFullScreen(value);
    return mainWindow.isFullScreen();
  });
  ipcMain.handle("jaitra:quit", event => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) return;
    quitting = true;
    app.quit();
  });
  let connected = false;
  ipcMain.handle("jaitra:get-snapshot", async () => {
    try {
      const snapshot = await coreRequest(connected ? "/api/v1/snapshot" : "/api/v1/snapshot?connect=true");
      connected = true;
      return snapshot;
    } catch (error) {
      connected = false;
      throw error;
    }
  });
  ipcMain.handle("jaitra:learning", (_, method: string, item?: unknown) => {
    if (!["GET","POST","DELETE"].includes(method)) throw new Error("Invalid learning request");
    return coreRequest("/api/v1/learning", {
      method, headers: { "Content-Type":"application/json" }, body: JSON.stringify(item),
    }, method === "DELETE" ? 120000 : 5000);
  });
  ipcMain.handle("jaitra:tuning", (_, method: string, item?: unknown) => {
    if (!["GET","POST","DELETE"].includes(method)) throw new Error("Invalid tuning request");
    return coreRequest("/api/v1/tuning", {
      method, headers: { "Content-Type": "application/json" },
      body: method === "POST" ? JSON.stringify(item) : undefined,
    });
  });
  ipcMain.handle("jaitra:gallery", (_, action, value) => gallery(join(process.env.LOCALAPPDATA!, "JaitraPlay", "Gallery"), action, value));
  ipcMain.handle("jaitra:stickers", (_, id?: string) => {
    if (id === undefined) return coreRequest("/api/v1/stickers");
    if (typeof id !== "string" || !/^[a-z_]{1,40}$/.test(id)) throw new Error("Invalid activity");
    return coreRequest("/api/v1/stickers/" + id, { method: "POST" });
  });
  ipcMain.handle("jaitra:ai-model", (_, model?: string) =>
    coreRequest("/api/v1/ai-model", model === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }),
    }));
  ipcMain.handle("jaitra:local-health", async () => {
    const health = await coreRequest("/api/v1/health") as { localProvider: unknown };
    return health.localProvider;
  });
  ipcMain.handle("jaitra:game-focus", (_, active: boolean) =>
    coreRequest("/api/v1/game-focus?active=" + Boolean(active), { method: "POST" }, 10000));
  ipcMain.handle("jaitra:activity", () => coreRequest("/api/v1/activity", { method: "POST" }));
  ipcMain.handle("jaitra:send-command", (_event, type: unknown) => {
    if (type !== "BEGIN_INTERACTION" && type !== "WELCOME_COMPLETE") {
      throw new Error("Unsupported child command");
    }
    return coreRequest("/api/v1/commands", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiVersion: "1.0", requestId: randomUUID(), type, payload: {} }),
    });
  });
  ipcMain.handle("jaitra:get-question", (_event, activityId: unknown, request: unknown) => {
    if (typeof activityId !== "string" || ![
      "thumbs_quiz", "picture_guess", "colours_shapes", "memory_cards", "riddle_guess", "rhyme_time",
      "good_manners", "counting_numbers", "shapes_sorting", "animal_sounds", "daily_routine",
    ].includes(activityId)) {
      throw new Error("Unsupported activity");
    }
    const body = request as QuestionRequest;
    return coreRequest(`/api/v1/activities/${encodeURIComponent(activityId)}/question`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, 70000);
  });
  ipcMain.handle("jaitra:create-storybook", (_event, topic: unknown) => {
    if (topic !== null && (typeof topic !== "string" || topic.length < 3 || topic.length > 120)) {
      throw new Error("Invalid story topic");
    }
    return coreRequest("/api/v1/storybooks", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic }),
    }, 10000);
  });
  ipcMain.handle("jaitra:build-story", (_, choices) =>
    coreRequest("/api/v1/build-story", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choices),
    }, 25000));
  ipcMain.handle("jaitra:list-storybooks", () => coreRequest("/api/v1/storybooks", undefined, 10000));
  ipcMain.handle("jaitra:get-storybook", (_event, storyId: unknown) => {
    if (!validStoryId(storyId)) throw new Error("Invalid story id");
    return coreRequest(`/api/v1/storybooks/${storyId}`, undefined, 10000);
  });
  ipcMain.handle("jaitra:get-storybook-image", (_event, storyId: unknown, pageNumber: unknown) => {
    if (!validStoryId(storyId) || !Number.isInteger(pageNumber) || Number(pageNumber) < 1 || Number(pageNumber) > 15) {
      throw new Error("Invalid story image request");
    }
    return coreImageRequest(`/api/v1/storybooks/${storyId}/pages/${Number(pageNumber)}/image`);
  });
}

let quitting = false;

function createWindow(): BrowserWindow {
  const path = join(app.getPath("userData"), "window.json");
  let bounds = {};
  let fullscreen = true;
  try {
    const saved = JSON.parse(readFileSync(path, "utf8"));
    const displays = screen.getAllDisplays();
    bounds = restoreBounds(saved, displays.find(d => d.id === saved.display)?.workArea ?? screen.getPrimaryDisplay().workArea);
    fullscreen = saved.fullscreen !== false;
  } catch { /* First launch or unreadable preferences. */ }
  const window = new BrowserWindow({
    title: "JAITRA Play",
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: "#10253f",
    ...bounds,
    fullscreen,
    autoHideMenuBar: true,
    show: Boolean(developmentUrl),
    webPreferences: {
      preload: join(directory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: Boolean(developmentUrl),
    },
  });

  window.removeMenu();
  const remember = () => {
    const normal = window.getNormalBounds();
    const display = screen.getDisplayMatching(window.getBounds()).id;
    try {
      writeFileSync(path, JSON.stringify({ ...normal, display, fullscreen: window.isFullScreen() }));
    } catch { trace("window.save.failed"); }
  };
  window.on("moved", remember);
  window.on("resized", remember);
  window.on("enter-full-screen", remember);
  window.on("leave-full-screen", remember);
  window.on("close", event => {
    if (quitting || window.webContents.isCrashed()) return;
    event.preventDefault();
    window.webContents.send("jaitra:request-exit");
  });
  window.webContents.on("render-process-gone", (_event, details) => trace("renderer.gone", { reason: details.reason, exitCode: details.exitCode }));
  window.on("unresponsive", () => trace("renderer.unresponsive"));
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("preload-error", (_event, preloadPath, error) => {
    console.error(`JAITRA preload failed (${preloadPath}):`, error);
  });
  window.webContents.on("did-fail-load", (_event, code, description) => {
    console.error(`JAITRA renderer failed to load (${code}): ${description}`);
  });
  window.webContents.on("before-input-event", (event, input) => {
    const blocked = input.key === "F12" || (input.control && input.shift && ["I", "J", "C"].includes(input.key));
    if (!developmentUrl && blocked) event.preventDefault();
  });
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => {
    mainWindow = null;
  });

  if (developmentUrl) void window.loadURL(developmentUrl);
  else {
    const root = join(directory, "..");
    void Promise.resolve(coreStartup).then(() => {
      if (!window.isDestroyed()) liveUpdates(window, root, async () => {
        await Promise.allSettled(progressWrites);
        if (!coreStartup) return;
        const check = ensureCurrentCore(root, trace);
        coreStartup = check.catch(() => undefined);
        await check;
      }, trace);
    });
  }

  if (developmentUrl) {
    window.show();
    window.focus();
  }
  return window;
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(contents === mainWindow?.webContents && permission === "media" && details.isMainFrame && "mediaTypes" in details && details.mediaTypes?.length === 1 && ["audio", "video"].includes(details.mediaTypes[0]));
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) =>
    contents === mainWindow?.webContents && permission === "media" && details.isMainFrame && (details.mediaType === "audio" || details.mediaType === "video")
  );
  if (process.platform === "win32" && coreUrl.replace(/\/$/, "") === managedCoreUrl) {
    coreStartup = ensureCurrentCore(join(directory, ".."), trace).catch((error: unknown) => {
      const failure = error instanceof Error ? error : new Error(String(error));
      trace("core.startup.failed", { error: failure.message });
      return failure;
    });
  }
  installIpcHandlers();
  mainWindow = createWindow();
});

app.on("activate", () => {
  if (mainWindow === null) mainWindow = createWindow();
});

app.on("window-all-closed", () => {
  coreLifetime.abort();
  app.quit();
});
