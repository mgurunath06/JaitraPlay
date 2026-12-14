type Point = { x: number; y: number; visibility?: number };
export interface Sample {
  width?: number;
  handMs?: number;
  faceMs?: number;
  speeds?: string;
  faceDevice?: string;
  handBackend?: string;
  backend?: string;
  handsRan?: boolean;
  landmarkerRan?: boolean;
  world?: { x: number; y: number; z: number }[][];
  hands?: Point[][];
  signs?: { categoryName: string; score: number }[];
  scores: Record<string, number>;
  matrix?: number[];
  pose?: Point[];
  aspect: number;
}
export function wheel(hands: Point[][], aspect: number) {
  const centres = hands
    .map((hand) => {
      const palm = [0, 5, 9, 13, 17].map((i) => hand[i]).filter(Boolean);
      return {
        x: palm.reduce((s, p) => s + p.x, 0) / palm.length,
        y: palm.reduce((s, p) => s + p.y, 0) / palm.length,
      };
    })
    .sort((a, b) => b.x - a.x); // mirrored camera
  const [left, right] = centres;
  if (!right || left.x - right.x < 0.05) return;
  return Math.atan2(right.y - left.y, (left.x - right.x) * aspect);
}
export class Euro {
  x = 0;
  velocity = 0;
  last = -1;
  filter(x: number, t: number) {
    const dt = (t - this.last) / 1000;
    const alpha = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    if (this.last < 0 || dt > 0.35) {
      this.x = x;
      this.velocity = 0;
    } else if (dt > 0) {
      this.velocity += alpha(2) * ((x - this.x) / dt - this.velocity);
      this.x += alpha(5 + Math.abs(this.velocity) * 0.8) * (x - this.x);
    }
    this.last = t;
    return Math.abs(this.x) < 0.07 ? 0 : Math.min(1, Math.max(-1, this.x));
  }
}
export function thumbSeen(s: Sample) {
  if (s.signs?.some(g => g?.categoryName === "Thumb_Up" && g.score >= 0.3)) return true;
  return !!s.world?.some((p, i) => {
    const sign = s.signs?.[i]?.categoryName;
    if (sign === "Closed_Fist" || sign === "Open_Palm" || p.length < 21) return false;
    const distance = (a: number, b: number) =>
      Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y, p[a].z - p[b].z);
    // Compare joint spans to bone lengths so the rule scales with the child's hand.
    const thumb = distance(2, 4);
    return p[2].y - p[4].y > 0.7 * thumb &&
      thumb > 0.9 * (distance(2, 3) + distance(3, 4)) &&
      distance(4, 5) > 0.55 * distance(5, 17) &&
      [8, 12, 16, 20].every(tip =>
        distance(tip, tip-3) < 0.85 * (distance(tip, tip-1) + distance(tip-1, tip-2) + distance(tip-2, tip-3)));
  });
}

class FrameHold {
  private frames: { t: number; seen: boolean }[] = [];
  private start = -Infinity;
  update(t: number, seen: boolean) {
    this.frames = this.frames.filter(frame => frame.t > t - 300);
    if (!this.frames.length) this.start = t;
    this.frames.push({ t, seen });
    return t - this.start >= 300 && this.frames.filter(frame => frame.seen).length >= 0.6 * this.frames.length;
  }
}

export class Driver {
  private thumbHold = new FrameHold();
  private palmHold = new FrameHold();
  filters = Array.from({ length: 7 }, () => new Euro());
  smile = -1;
  ready = 0;
  mouth = false;
  neutral = 0;

  hip = 0;
  calibrated = 0;
  last = -1;
  knee = 0;
  runUntil = 0;
  read(s: Sample, t: number, room: boolean, head: boolean, _big: boolean) {
    const p = s.pose?.length && s.pose.length >= 29 ? s.pose : undefined,
      hands = s.hands ?? [],
      m = s.matrix;
    const a = room && p ? p[11] : undefined,
      b = p?.[12];
    const hips = p ? (p[23].y + p[24].y) / 2 : 0;
    const angle = room
      ? a && b
        ? Math.atan2(b.y - a.y, Math.abs(a.x - b.x) * s.aspect)
        : undefined
      : head
        ? m
          ? Math.atan2(m[1], m[0]) + m[8] * 0.45
          : undefined
        : wheel(hands, s.aspect);
    // The camera can run at only a few frames a second; don't treat one slow frame as a release.
    if (t - this.last > 700) {
      this.smile = -1;
      this.mouth = false;
    }
    if (angle !== undefined && this.calibrated < 5000) {
      const dt = this.last < 0 ? 1 : Math.min(100, t - this.last);
      this.calibrated += dt;
      const weight = dt / this.calibrated;
      this.neutral += (angle - this.neutral) * weight;
      this.hip += (hips - this.hip) * weight;
    }
    this.last = t;
    const sign = (name: string) => s.signs?.some((g) => g?.categoryName === name && g.score > 0.34);
    if (p) {
      const diff = p[25].y - p[26].y;
      if (Math.abs(diff) > 0.035 && Math.sign(diff) !== this.knee) {
        this.knee = Math.sign(diff);
        this.runUntil = t + 800;
      }
    }
    const smooth = (i: number, value: number) => this.filters[i].filter(value, t);
    const thumb = !room && thumbSeen(s);
    const go = room ? smooth(1, Number(!!p && t < this.runUntil)) > 0.44 : this.thumbHold.update(t, thumb);
    const stop = room
      ? smooth(2, Number(!!p && p[15].y < p[11].y && p[16].y < p[12].y)) > 0.44
      : this.palmHold.update(t, !!sign("Open_Palm"));
    const smile = smooth(3, ((s.scores.mouthSmileLeft ?? 0) + (s.scores.mouthSmileRight ?? 0)) / 2) > 0.4;
    if (!smile) this.smile = -1;
    else if (this.smile < 0) this.smile = t;
    const jump = smooth(4, room && p ? (this.hip - hips) * 10 : 0) > 0.68;
    const turbo = t >= this.ready && (room ? jump : smile && t - this.smile >= 280);
    if (turbo) this.ready = t + 3500;
    // A child's "ooh" or "aah" rarely reaches adult jaw scores; accept either shape.
    const jaw = smooth(5, s.scores.jawOpen ?? 0),
      ooh = smooth(6, s.scores.mouthFunnel ?? 0);
    const open = Math.max(jaw, ooh * 0.85);
    const laughing = smile && jaw < 0.45;
    const horn = open > 0.3 && !laughing && !this.mouth;
    this.mouth = !laughing && open > (this.mouth ? 0.18 : 0.3);
    return {
      thumb,
      go,
      stop,
      turbo,
      horn,
      smile,
      face: !!m,
      tracked: room ? !!p : !!hands.length || (head && !!m),
      wheel: angle !== undefined,
      steer: smooth(0, angle === undefined ? 0 : (angle - this.neutral) * 2.6),
    };
  }
}
export function keys(code: string) {
  return (
    {
      ArrowLeft: "left",
      ArrowRight: "right",
      ArrowUp: "go",
      ArrowDown: "slow",
      Space: "turbo",
      KeyH: "horn",
      KeyW: "wave",
    } as Record<string, string>
  )[code];
}
export function gate(focus: string, number: boolean) {
  const letter = focus.match(/[a-z]/i)?.[0].toUpperCase() ?? "B";
  return number ? ["2", "3"] : [letter, letter === "A" ? "B" : "A"];
}
export function gateHit(x: number, number: boolean) {
  return number ? x > 0 : x <= 0;
}
export class Lap {
  distance = 0;
  finished = false;
  advance(speed: number, dt: number, reward: () => void) {
    if (this.finished) return;
    this.distance += speed * dt;
    if (this.distance >= 3000) {
      this.finished = true;
      reward();
    }
  }
}
