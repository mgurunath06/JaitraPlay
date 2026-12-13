import type { GestureRecognizerResult } from "@mediapipe/tasks-vision";
import type { FaceBox } from "./facePipeline";

const signs = {
  Thumb_Up: "thumbs up", Thumb_Down: "thumbs down", Open_Palm: "open palm",
  Closed_Fist: "closed fist", Pointing_Up: "pointing up", Victory: "victory", ILoveYou: "I love you",
} as const;
type Count = 0 | 1 | 2 | 3 | 4 | 5;
export interface Gesture {
  name: typeof signs[keyof typeof signs] | `fingers ${Count}` | "raise hand" | "both hands" | "wave";
  hand: "left" | "right" | "both";
  person: string | null;
  confidence: number;
  timestamp: number;
}
declare global {
  interface WindowEventMap { "jaitra:gesture": CustomEvent<Gesture> }
}

type Point = { x: number; y: number; z: number };
export function fingerCount(points: Point[]): Count {
  // World coordinates avoid camera rotation, aspect ratio and mirroring effects.
  const distance = (a: number, b: number) => {
    const p = points[a], q = points[b];
    return Math.hypot(p.x-q.x, p.y-q.y, p.z-q.z);
  };
  const extended = [8,12,16,20].filter(tip =>
    distance(tip,0) > distance(tip-2,0) && distance(tip,tip-3) >
      .85 * (distance(tip,tip-1)+distance(tip-1,tip-2)+distance(tip-2,tip-3)));
  const thumb = distance(4,17) > 1.15 * distance(3,17) && distance(4,5) > .55 * distance(5,17);
  return (extended.length + Number(thumb)) as Count;
}

export function owner(faces: FaceBox[], x: number, y: number) {
  const f = faces[0];
  if (faces.length !== 1 || f.name === "Unknown" ||
      Math.abs(x-f.x-f.w/2) > 1.6*f.w || Math.abs(y-f.y-f.h/2) > 1.8*f.h) return null;
  return f;
}

export type Candidate = Omit<Gesture,"timestamp"> & { track?: number };
export function candidates(result: GestureRecognizerResult, faces: FaceBox[], width: number, height: number) {
  const items: Candidate[] = [];
  result.landmarks.forEach(([wrist], i) => {
    const side = result.handedness[i][0];
    if (!side || side.score < .6) return;
    // MediaPipe assumes selfie input. Only the preview is mirrored.
    const hand = side.categoryName === "Left" ? "right" : "left";
    const face = owner(faces, wrist.x*width, wrist.y*height);
    const person = face?.name ?? null;
    const sign = result.gestures[i][0];
    const name = signs[sign?.categoryName as keyof typeof signs];
    if (name && sign.score >= .5) items.push({name, hand, person, track:face?.id, confidence:sign.score});
    items.push({name:`fingers ${fingerCount(result.worldLandmarks[i])}`, hand, person, track:face?.id, confidence:side.score});
  });
  return items;
}

export class GestureGate {
  private holds = new Map<string, {start:number; fired:boolean}>();
  private cooldown = new Map<string, number>();
  private last = 0;
  holdMs: number;
  cooldownMs: number;
  constructor(holdMs = 250, cooldownMs = 800) {
    this.holdMs = holdMs;
    this.cooldownMs = cooldownMs;
  }

  update(items: Candidate[], now: number, fired?: (item: Gesture, hold: number) => void): string {
    if (now-this.last > 200) this.holds.clear();
    this.last = now;
    const active = new Set<string>();
    const labels: string[] = [];
    for (const {track, ...item} of items) {
      const label = item.hand + " " + item.name;
      const key = JSON.stringify([label,track,item.person]);
      if (active.has(key)) continue;
      active.add(key);
      const hold = this.holds.get(key) ?? {start:now, fired:false};
      this.holds.set(key,hold);
      if (now-hold.start < this.holdMs) continue;
      labels.push(label);
      if (hold.fired || now < (this.cooldown.get(label) ?? 0)) continue;
      hold.fired = true;
      this.cooldown.set(label,now+this.cooldownMs);
      const detail = {...item, timestamp:performance.now()};
      fired?.(detail, now-hold.start);
      window.dispatchEvent(new CustomEvent<Gesture>("jaitra:gesture",{detail}));
    }
    for (const key of this.holds.keys()) if (!active.has(key)) this.holds.delete(key);
    return labels.join(", ");
  }
}
