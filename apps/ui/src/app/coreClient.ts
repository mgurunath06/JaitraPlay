import { coreFetch } from "./coreFetch";
import { readSettings } from "../setup/settings";
import type { GeneratedQuestion, QuestionRequest, StateSnapshot, StorybookLibraryItem, StorybookSnapshot } from "../../../../packages/contracts/src";

type CommandType = "BEGIN_INTERACTION" | "WELCOME_COMPLETE";

let connected = false;
async function getSnapshot(): Promise<StateSnapshot> {
  if (window.jaitra) return window.jaitra.getSnapshot();
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");

  const path = connected ? "/api/v1/snapshot" : "/api/v1/snapshot?connect=true";
  connected = false;
  const response = await coreFetch(path, { cache: "no-store" }, 2000);
  connected = response.ok;
  if (!response.ok) throw new Error(`Core snapshot failed: ${response.status}`);
  return (await response.json()) as StateSnapshot;
}

async function noteActivity(): Promise<void> {
  if (window.jaitra) { await window.jaitra.noteActivity(); return; }
  if (!import.meta.env.DEV) return;
  await coreFetch("/api/v1/activity", { method: "POST" });
}

async function sendCommand(type: CommandType): Promise<unknown> {
  if (window.jaitra) return window.jaitra.sendCommand(type);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");

  const response = await coreFetch("/api/v1/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apiVersion: "1.0",
      requestId: crypto.randomUUID(),
      type,
      payload: {},
    }),
  });
  if (!response.ok) throw new Error(`Core command failed: ${response.status}`);
  return response.json();
}

async function getQuestion(activityId: string, request: QuestionRequest): Promise<GeneratedQuestion> {
  request = { ...request, fresh: true };
  const letters = (readSettings().weeklyFocus ?? "").toLowerCase().match(/\b[a-z]\b/g);
  if (letters) request = { ...request, weeklyLetters: [...new Set(letters)].join("") };
  if (window.jaitra) return window.jaitra.getQuestion(activityId, request);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");

  const response = await coreFetch(`/api/v1/activities/${encodeURIComponent(activityId)}/question`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(`Question generation failed: ${response.status}`);
  return (await response.json()) as GeneratedQuestion;
}

async function transcribe(request: { audio: string; sampleRate: number; phrases?: string[] }): Promise<{ text: string }> {
  if (window.jaitra) return window.jaitra.transcribe(request);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");
  const response = await coreFetch("/api/v1/voice/transcribe", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  }, 30000);
  if (!response.ok) throw new Error("Voice unavailable");
  return response.json();
}

async function createStorybook(topic: string | null): Promise<StorybookSnapshot> {
  if (window.jaitra) return window.jaitra.createStorybook(topic);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");
  const response = await coreFetch("/api/v1/storybooks", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic }),
  });
  if (!response.ok) throw new Error(`Story creation failed: ${response.status}`);
  return response.json() as Promise<StorybookSnapshot>;
}

async function listStorybooks(): Promise<StorybookLibraryItem[]> {
  if (window.jaitra) return window.jaitra.listStorybooks();
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");
  const response = await coreFetch("/api/v1/storybooks", { cache: "no-store" });
  if (!response.ok) throw new Error(`Story library failed: ${response.status}`);
  return response.json() as Promise<StorybookLibraryItem[]>;
}

async function getStorybook(storyId: string): Promise<StorybookSnapshot> {
  if (window.jaitra) return window.jaitra.getStorybook(storyId);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");
  const response = await coreFetch(`/api/v1/storybooks/${encodeURIComponent(storyId)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Story status failed: ${response.status}`);
  return response.json() as Promise<StorybookSnapshot>;
}

async function getStorybookImage(storyId: string, pageNumber: number): Promise<string> {
  if (window.jaitra) return window.jaitra.getStorybookImage(storyId, pageNumber);
  if (!import.meta.env.DEV) throw new Error("Electron bridge is unavailable");
  const response = await coreFetch(`/api/v1/storybooks/${encodeURIComponent(storyId)}/pages/${pageNumber}/image`, undefined, 15000);
  if (!response.ok) throw new Error(`Core image request failed: ${response.status}`);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    void response.blob().then(blob => reader.readAsDataURL(blob)).catch(reject);
  });
}

export const coreClient = { getSnapshot, noteActivity, sendCommand, getQuestion, transcribe, createStorybook, listStorybooks, getStorybook, getStorybookImage };
