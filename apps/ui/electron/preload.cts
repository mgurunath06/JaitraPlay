import { contextBridge, ipcRenderer } from "electron";

let flushProgress: (() => Promise<void>) | undefined;

// The original seeded bundle also runs this preload. Only recognise known safe screens.
if (location.protocol === "file:") {
  let input = Date.now(), locked = false;
  const screen = () => {
    const has = (selector: string) => document.querySelector(selector);
    if (!has("main.stage:not(.recovery)")) return null;
    if (has(".identity-open,.setup-overlay,.play-camera,.exit-overlay,[role=dialog]")) return "busy";
    if (has(".island:not([hidden])")) return "home";
    if (has("[data-update-break],.lp-podium,.park,.move-finale,.memory-grid + .game-feedback.success, .desk-game > button.desk-cue:last-child")) return "summary";
    if (has(".destination,#welcome-title,#hello-title")) return "menu";
    return "busy";
  };
  for (const name of ["keydown", "pointerdown", "wheel", "click"]) {
    window.addEventListener(name, event => {
      if (locked) { event.preventDefault(); event.stopImmediatePropagation(); }
      else input = Date.now();
    }, true);
  }
  let movement = input;
  window.addEventListener("pointermove", () => { movement = Date.now(); });
  window.addEventListener("DOMContentLoaded", () => {
    if (location.hash === "#updated") {
      const style = document.createElement("style");
      style.textContent = ".brand-splash{display:none} .recovery:not(:has(button)){visibility:hidden} .stage-hub{animation:refresh-in .25s} @keyframes refresh-in{from{opacity:0}}";
      document.head.append(style);
    }
    setInterval(() => {
      const current = screen();
      if (!locked && current) ipcRenderer.send("jaitra:screen", current, Date.now() - Math.max(input, movement));
    }, 400);
  });
  ipcRenderer.on("jaitra:update-ready", async (_, id: string, expected: string) => {
    if (locked || screen() !== expected || Date.now() - input < 750 ||
        (expected === "menu" && Date.now() - movement < 60000)) return;
    locked = true;
    document.body.inert = true;
    window.dispatchEvent(new Event("jaitra:pause-voice"));
    window.speechSynthesis?.cancel();
    await flushProgress?.();
    ipcRenderer.send("jaitra:accept", id);
  });
  ipcRenderer.on("jaitra:resume", () => {
    locked = false;
    document.body.inert = false;
    input = Date.now();
  });
}

type CommandType = "BEGIN_INTERACTION" | "WELCOME_COMPLETE";
interface QuestionRequest {
  previousPrompt: string | null;
  neededHint: boolean;
  recentPrompts: string[];
}

contextBridge.exposeInMainWorld("jaitra", {
  beforeUpdate: (flush: () => Promise<void>) => {
    flushProgress = flush;
    return () => { flushProgress = undefined; };
  },
  diagnostic: (event: string, data: Record<string, string | number | boolean>) => ipcRenderer.send("jaitra:diagnostic", event, data),
  people: (action: "get" | "save" | "rename" | "delete" | "family" | "album" | "backups" | "restore" | "export", payload?: unknown) => ipcRenderer.invoke("jaitra:people", action, payload),
  faces: (crops: string[], enroll: boolean | {id:string; name:string; relationship?:string; nickname?:string|null; append?:boolean; angles?:number[]} | {verify:string} | {observation:unknown}) => ipcRenderer.invoke("jaitra:faces", crops, enroll),
  identity: (action: "get" | "save" | "delete", profile?: unknown) => ipcRenderer.invoke("jaitra:identity", action, profile),
  transcribe: (request: { audio: string; sampleRate: number; phrases?: string[] }) => ipcRenderer.invoke("jaitra:transcribe", request),
  fullscreen: (value?: boolean) => ipcRenderer.invoke("jaitra:fullscreen", value),
  onExitRequest: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("jaitra:request-exit", listener);
    return () => { ipcRenderer.removeListener("jaitra:request-exit", listener); };
  },
  quit: () => ipcRenderer.invoke("jaitra:quit"),
  getSnapshot: () => ipcRenderer.invoke("jaitra:get-snapshot"),
  onCoreRetry: (callback: (retrying: boolean) => void) => {
    const listener = (_event: unknown, retrying: boolean) => callback(retrying);
    ipcRenderer.on("jaitra:core-retry", listener);
    return () => { ipcRenderer.removeListener("jaitra:core-retry", listener); };
  },
  learning: (method: string, item?: unknown) => ipcRenderer.invoke("jaitra:learning", method, item),
  tuning: (method: string, item?: unknown) => ipcRenderer.invoke("jaitra:tuning", method, item),
  gallery: (action: string, value?: string) => ipcRenderer.invoke("jaitra:gallery", action, value),
  stickers: (id?: string) => ipcRenderer.invoke("jaitra:stickers", id),
  aiModel: (model?: string) => ipcRenderer.invoke("jaitra:ai-model", model),
  localHealth: () => ipcRenderer.invoke("jaitra:local-health"),
  gameFocus: (active: boolean) => ipcRenderer.invoke("jaitra:game-focus", active),
  noteActivity: () => ipcRenderer.invoke("jaitra:activity"),
  sendCommand: (type: CommandType) => ipcRenderer.invoke("jaitra:send-command", type),
  getQuestion: (activityId: string, request: QuestionRequest) =>
    ipcRenderer.invoke("jaitra:get-question", activityId, request),
  createStorybook: (topic: string | null) => ipcRenderer.invoke("jaitra:create-storybook", topic),
  buildStory: (choices: unknown) => ipcRenderer.invoke("jaitra:build-story", choices),
  listStorybooks: () => ipcRenderer.invoke("jaitra:list-storybooks"),
  getStorybook: (storyId: string) => ipcRenderer.invoke("jaitra:get-storybook", storyId),
  getStorybookImage: (storyId: string, pageNumber: number) =>
    ipcRenderer.invoke("jaitra:get-storybook-image", storyId, pageNumber),
});
