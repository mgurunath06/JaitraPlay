type Point = { x: number; y: number; visibility?: number };

export class Engagement {
  private seen = -Infinity;
  private active = -Infinity;
  private since = Infinity;
  private candidate = -Infinity;
  private nextReaction = 0;
  private reactions = 0;

  sample(now: number, moving: boolean, confirmed = false) {
    if (now - this.seen > 1200) {
      this.since = now;
      this.candidate = -Infinity;
    }
    this.seen = now;
    if (!moving) return;
    if (confirmed || (now > this.candidate && now - this.candidate <= 800)) this.active = now;
    this.candidate = now;
  }

  tap(now: number) { this.since = now; }

  read(now: number) {
    const reliable = now - this.seen <= 1200;
    const engaged = reliable && now - this.active < 6000;
    const soft = reliable && now - Math.max(this.since, this.active) >= 18000;
    const react = engaged && now - this.active < 800 && now >= this.nextReaction;
    if (react) this.nextReaction = now + 20000;
    return { soft, react, bonus: react && ++this.reactions % 4 === 0 };
  }
}

let session: Engagement | undefined;
let previous: { time: number; points: (Point | undefined)[] } | undefined;
export function beginEngagement() {
  previous = undefined;
  session = new Engagement();
  return session;
}
export function endEngagement() {
  session = undefined;
  previous = undefined;
}
export function faceCue(smile: boolean) {
  session?.sample(performance.now(), smile);
}
export function motionCue(pose?: Point[], hand?: Point[], wave = false) {
  if (!session) return;
  const now = performance.now();
  const points = [pose?.[0], pose?.[11], pose?.[12], pose?.[15], pose?.[16], hand?.[0]]
    .map(p => p && (p.visibility ?? 1) >= .65 ? p : undefined);
  if (!points.some(Boolean) && !wave) return;
  if (!wave && previous && now - previous.time < 180) return;
  const moved = previous && now - previous.time < 700 && points.some((p, i) => {
    const last = previous?.points[i];
    return p && last && Math.hypot(p.x - last.x, p.y - last.y) > .045;
  });
  previous = { time: now, points };
  session.sample(now, wave || !!moved, wave);
}

let streams = 0;
export function reserveCamera() {
  streams++;
  window.dispatchEvent(new Event("jaitra:game-camera"));
  return () => { streams--; };
}

export function cameraBusy() { return streams > 0; }
