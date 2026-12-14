import type { Sample } from "./drive";

export class GestureLog {
  private start?: number;
  private frames = 0;
  private intervals = 0;
  private handMs = 0;
  private faceMs = 0;
  private go = false;
  private stop = false;
  private best?: Sample;

  private keys: string[] = [];
  private leanPeak = 0;
  /** Largest sideways head offset this second (signed), to tune the body-lean threshold. */
  lean(offset: number) {
    if (Math.abs(offset) > Math.abs(this.leanPeak)) this.leanPeak = offset;
  }
  fired(key: string) {
    this.keys.push(key);
    this.go ||= key === "go";
    this.stop ||= key === "stop";
  }

  sample(game: string, s: Sample, t: number) {
    if (this.start === undefined) this.start = t;
    else this.intervals++;
    this.frames++;
    this.handMs += s.handMs ?? 0;
    this.faceMs += s.faceMs ?? 0;
    // Keep the last frame with the most hands, even if detection drops at the boundary.
    if ((s.hands?.length ?? 0) >= (this.best?.hands?.length ?? 0)) this.best = s;
    const elapsed = t - this.start;
    if (elapsed < 1000) return;
    const { width = 0, hands = [], signs = [], aspect } = this.best ?? s;
    const pixels = (i: number) => {
      const h = hands[i];
      return h?.[9] ? Math.round(width * Math.hypot(h[0].x-h[9].x, (h[0].y-h[9].y)/aspect)) : 0;
    };
    window.jaitra?.diagnostic?.("gestures", {
      game, width, height: Math.round(width / aspect), fps: Math.round(this.intervals * 1000 / elapsed),
      backend: s.handBackend ?? "", handMs: Math.round(this.handMs * 10 / this.frames) / 10,
      faceBackend: s.backend ?? "", faceMs: Math.round(this.faceMs * 10 / this.frames) / 10, speeds: s.speeds ?? "",
      hands: hands.length, handPx: pixels(0), handPx2: pixels(1),
      sign: signs[0]?.categoryName ?? "", score: signs[0]?.score ?? 0,
      sign2: signs[1]?.categoryName ?? "", score2: signs[1]?.score ?? 0,
      go: this.go, stop: this.stop, fired: this.keys.join(" ").slice(0, 100),
      lean: Math.round(this.leanPeak * 1000) / 1000,
    });
    this.keys = [];
    this.leanPeak = 0;
    this.start = t;
    this.intervals = this.frames = this.handMs = this.faceMs = 0;
    this.go = this.stop = false;
    this.best = undefined;
  }
}
