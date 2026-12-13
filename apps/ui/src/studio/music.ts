import { output } from "../components/audio";
import type { Sample } from "../road/drive";

export const pads = ["🥁", "🚂", "🚙", "🐦", "🐱", "🎵", "🎶", "🔔"];
export const tickMs = 150,
  steps = 4 * 4 * 4;
export function slot(tick: number) {
  return tick % steps;
}
export function padKey(key: string) {
  return /^[1-8]$/.test(key) ? Number(key) - 1 : -1;
}
export function gesture(s: Sample) {
  const [a, b] = s.hands ?? [];
  if (a?.[9] && b?.[9] && Math.hypot(a[9].x - b[9].x, a[9].y - b[9].y) < 0.16) return 0;
  const index = s.signs?.findIndex((g) => g?.categoryName === "Pointing_Up" && g.score > 0.35) ?? -1;
  const tip = s.hands?.[index]?.[8];
  if (!tip) return -1;
  return Math.min(3, Math.max(0, Math.floor((1 - tip.x) * 4))) + (tip.y >= 0.5 ? 4 : 0);
}
export function sound(i: number) {
  if (!window.AudioContext) return;
  const bus = output(),
    ctx = bus.context as AudioContext;
  if (ctx.state === "suspended") void ctx.resume();
  function tone(hz: number, end: number, duration: number, type: OscillatorType = "sine", delay = 0) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(end, t + duration * 0.65);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g);
    g.connect(bus);
    o.start(t);
    o.stop(t + duration);
  }
  switch (i) {
    case 0:
      tone(168, 40, 0.38);
      break;
    case 1:
      tone(720, 820, 1.2);
      tone(915, 990, 1.2);
      break;
    case 2:
      tone(330, 330, 0.42, "triangle");
      tone(415, 415, 0.42, "triangle");
      break;
    case 3:
      tone(1100, 2400, 0.24);
      tone(1450, 2700, 0.25, "sine", 0.16);
      break;
    case 4:
      tone(460, 890, 0.32, "triangle");
      tone(870, 380, 0.62, "triangle", 0.14);
      break;
    default: {
      const note = [523.25, 587.33, 659.25][i - 5];
      tone(note, note, 0.9);
    }
  }
}
