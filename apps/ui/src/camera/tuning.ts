import { coreFetch } from "../app/coreFetch";
import type { Sample } from "../road/drive";

export interface Report {
  camera: number;
  face: number;
  hands: number;
  landmarker: number;
  faceDevice: string;
  handsDevice: string;
  landmarkerDevice: string;
  p50: number | null;
  p95: number | null;
  matched: number;
  status: string;
}
export interface Summary {
  check: Report | null;
  events: {
    game: string;
    gesture: string;
    count: number;
    false: number;
    miss: number;
    handPx50?: number;
    hold50?: number;
    confidence50?: number;
    visibility50?: number;
  }[];
}

export async function tuning(method: "GET" | "POST" | "DELETE", item?: unknown): Promise<Summary> {
  if (window.jaitra?.tuning) return window.jaitra.tuning(method, item);
  if (!import.meta.env.DEV) throw new Error("Core unavailable");
  const response = await coreFetch("/api/v1/tuning", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(item),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Tuning unavailable");
  return response.json();
}

type Game = "road" | "express" | "letters" | "labels";
type Outcome = "action" | "false" | "miss";
export function log(
  game: Game,
  gesture: string,
  outcome: Outcome,
  metrics: Record<string, number | undefined> = {},
) {
  void tuning("POST", { game, gesture, outcome, ...metrics }).catch(() => {
    /* Play continues offline. */
  });
}

export function metrics(s: Sample, gesture: string) {
  const category = gesture === "thumb" ? "Thumb_Up" : gesture === "palm" ? "Open_Palm" : "";
  const index = s.signs?.findIndex((g) => g?.categoryName === category) ?? -1;
  const hand = s.hands?.[Math.max(0, index)];
  const points = s.pose ? [11, 12, 15, 16].map((i) => s.pose?.[i]) : hand;
  const visible = points?.flatMap((p) => (p?.visibility === undefined ? [] : [p.visibility]));
  const { mouthSmileLeft: left, mouthSmileRight: right, jawOpen: jaw } = s.scores;
  const visibility = visible?.length ? Math.min(...visible) : undefined;
  const confidence =
    gesture === "mouth"
      ? jaw
      : gesture === "smile" && left !== undefined && right !== undefined
        ? (left + right) / 2
        : (s.signs?.[index]?.score ?? visibility);
  const handPx =
    hand?.[9] && s.width
      ? Math.round(s.width * Math.hypot(hand[0].x - hand[9].x, (hand[0].y - hand[9].y) / s.aspect))
      : undefined;
  return { confidence, visibility, handPx, left, right, jaw };
}

// Keep only scalars while a gesture is held. Release or leaving the game flushes it.
export class PlayLog {
  private held = new Map<
    string,
    { start: number; end: number; outcome: Outcome; values: ReturnType<typeof metrics> }
  >();
  constructor(private game: Game) {}
  update(s: Sample, t: number, active: Record<string, boolean>, ignored: string[], smileSince = -1) {
    for (const [name, event] of this.held) if (!active[name] || t - event.end > 350) this.finish(name);
    for (const [name, on] of Object.entries(active)) {
      if (!on) continue;
      const event = this.held.get(name);
      if (event) event.end = t;
      else
        this.held.set(name, {
          start: name === "smile" && smileSince >= 0 ? smileSince : t,
          end: t,
          outcome: ignored.includes(name) ? "false" : "action",
          values: metrics(s, name),
        });
    }
  }
  finish(name: string) {
    const event = this.held.get(name);
    if (!event) return;
    log(this.game, name, event.outcome, { ...event.values, hold: Math.round(event.end - event.start) });
    this.held.delete(name);
  }
  close() {
    for (const name of this.held.keys()) this.finish(name);
  }
}
