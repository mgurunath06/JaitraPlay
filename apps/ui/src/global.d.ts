import type { IdentityProfile } from "./identity/types";
import type { GeneratedQuestion, QuestionRequest, StateSnapshot, StorybookLibraryItem, StorybookSnapshot } from "../../../packages/contracts/src";

declare global {
  interface Window {
    jaitra?: {
      beforeUpdate?(flush: () => Promise<void>): () => void;
      diagnostic?(event: string, data: Record<string, string | number | boolean>): void;
      faces?(crops: string[], enroll: boolean | {id:string; name:string; relationship?:string; nickname?:string|null; append?:boolean; angles?:number[]} | {verify:string} | {observation:unknown}): Promise<unknown>;
      people?(action: "get" | "save" | "rename" | "delete" | "family" | "album" | "backups" | "restore" | "export", payload?: unknown): Promise<unknown>;
      identity(action: "get" | "save" | "delete", profile?: IdentityProfile): Promise<IdentityProfile | null | { saved?: boolean; deleted?: boolean }>;
      fullscreen?(value?: boolean): Promise<boolean>;
      onExitRequest?(callback: () => void): () => void;
      quit(): Promise<void>;
      transcribe(request: { audio: string; sampleRate: number; phrases?: string[] }): Promise<{ text: string }>;
      getSnapshot(): Promise<StateSnapshot>;
      onCoreRetry?(callback: (retrying: boolean) => void): () => void;
      learning?(method: string, item?: unknown): Promise<import("./states/learning").Summary>;
      tuning?(method: string, item?: unknown): Promise<import("./camera/tuning").Summary>;
      gallery?(action: "save" | "list" | "read" | "delete", value?: string): Promise<string[]>;
      aiModel?(model?: string): Promise<import("./setup/ModelPicker").Models>;
      localHealth?(): Promise<{ status: string; model: string; vramBytes: number }>;
      gameFocus?(active: boolean): Promise<unknown>;
      stickers?(id?: string): Promise<import('./states/island').Sticker[]>;
      noteActivity(): Promise<void>;
      sendCommand(type: "BEGIN_INTERACTION" | "WELCOME_COMPLETE"): Promise<unknown>;
      getQuestion(activityId: string, request: QuestionRequest): Promise<GeneratedQuestion>;
      createStorybook(topic: string | null): Promise<StorybookSnapshot>;
      buildStory?(choices: { hero: string; place: string; friend: string }): Promise<string[]>;
      listStorybooks(): Promise<StorybookLibraryItem[]>;
      getStorybook(storyId: string): Promise<StorybookSnapshot>;
      getStorybookImage(storyId: string, pageNumber: number): Promise<string>;
    };
  }
}

export {};
