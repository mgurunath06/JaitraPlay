import { readSettings } from "../setup/settings";
import type { GeneratedQuestion } from "../../../../packages/contracts/src";
export type MimoMood = "greeting" | "start" | "correct" | "encourage" | "hint";
export function reactMimo(mood: MimoMood) {
  window.dispatchEvent(new CustomEvent("mimo:react", { detail: mood }));
}
export function showMimoAnswer(question: GeneratedQuestion) {
  window.dispatchEvent(new CustomEvent<GeneratedQuestion>("mimo:answer", { detail: question }));
}
export function clearMimoAnswer() { window.dispatchEvent(new Event("mimo:answer-clear")); }
export function quietMimo() { window.speechSynthesis?.cancel(); }
export function localVoices() {
  return window.speechSynthesis?.getVoices().filter(v => v.localService) ?? [];
}

export function preferredVoice(voices: SpeechSynthesisVoice[], uri?: string) {
  return voices.find(v => uri && v.voiceURI === uri)
    ?? voices.find(v => /^en[-_]IN$/i.test(v.lang))
    ?? voices.find(v => /^en([-_]|$)/i.test(v.lang))
    ?? voices[0];
}

export function speakMimo(text: string) {
  const synthesis = window.speechSynthesis;
  if (!synthesis || typeof SpeechSynthesisUtterance === "undefined") return;
  const settings = readSettings();
  const voice = preferredVoice(localVoices(), settings.voiceURI);
  if (!voice) return;
  synthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice; utterance.rate = 0.9; utterance.pitch = 1.15; utterance.volume = settings.volumeCap ?? .7;
  synthesis.speak(utterance);
}
