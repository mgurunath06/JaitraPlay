import { afterEach, expect, it, vi } from "vitest";
import { readSettings, saveSettings } from "../setup/settings";
import { previewTone } from "./audio";
import { speakMimo } from "./mimo";

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

it("routes tones through one live, bounded master", () => {
  const connect = vi.fn();
  const gain = { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  vi.stubGlobal("AudioContext", class {
    destination = {};
    createGain() { return { context: this, gain, connect }; }
    createOscillator() { return { connect: vi.fn(), start: vi.fn(), stop: vi.fn() }; }
  });
  previewTone();
  expect(gain.value).toBe(.7);
  for (const [volumeCap, expected] of [[-.2, 0], [.3, .3], [2, 1]]) {
    saveSettings({ ...readSettings(), volumeCap });
    expect(gain.value).toBe(expected);
  }
  previewTone();
  expect(connect).toHaveBeenCalledTimes(3);
});

it("prefers India, remembers a local override and falls back when removed", () => {
  const us = { voiceURI: "us", lang: "en-US", localService: true };
  const india = { voiceURI: "in", lang: "en-IN", localService: true };
  const voices = [us, india];
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", { getVoices: () => voices, cancel: vi.fn(), speak });
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  speakMimo("Hi");
  expect(speak).toHaveBeenLastCalledWith(expect.objectContaining({ voice: india, volume: .7 }));
  saveSettings({ ...readSettings(), voiceURI: "us", volumeCap: .2 });
  speakMimo("Hi");
  expect(speak).toHaveBeenLastCalledWith(expect.objectContaining({ voice: us, volume: .2 }));
  voices.shift();
  speakMimo("Hi");
  expect(speak).toHaveBeenLastCalledWith(expect.objectContaining({ voice: india }));
});
