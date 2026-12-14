import { GestureLog } from "./gestureLog";
import { Engineer } from "../rail/journey";
import { metrics, log } from "../camera/tuning";
import type { Sample } from "./drive";

// A short dropout is not a release. Long gaps discard incomplete gestures.
export class Edges {
  held = 0;
  private states = new Map<string, { start: number; last: number; fired: boolean; ready: number }>();
  fire(name: string, on: boolean, t: number, hold = 280, cooldown = 480) {
    let a = this.states.get(name);
    if (!on) return false;
    if (!a || t - a.last > 450) {
      a = { start: t, last: t, fired: false, ready: a?.ready ?? 0 };
      this.states.set(name, a);
    }
    a.last = t;
    if (a.fired || t - a.start < hold) return false;
    a.fired = true;
    if (t < a.ready) return false;
    this.held = Math.round(t - a.start);
    a.ready = t + cooldown;
    return true;
  }
}

type Hand = { x: number; y: number }[];
function tipX(hand: Hand) {
  const tips = [8, 12, 16, 20].map((i) => hand[i]).filter(Boolean);
  if (!tips.length) return (hand[9] ?? hand[0]).x;
  return tips.reduce((sum, p) => sum + p.x, 0) / tips.length;
}
function handSize(hand: Hand, aspect: number) {
  const top = hand[12] ?? hand[9];
  return top && hand[0] ? Math.hypot((top.x - hand[0].x) * aspect, top.y - hand[0].y) : 0;
}

export class Controls {
  engineer = new Engineer();
  edges = new Edges();

  private diagnostics = new GestureLog();
  private missingSince?: number;
  private hinted = false;
  needsHint(s: Sample, t: number) {
    if (s.hands?.length) this.missingSince = undefined;
    else this.missingSince ??= t;
    if (this.hinted || this.missingSince === undefined || t - this.missingSince < 4000) return false;
    this.hinted = true;
    return true;
  }

  // Wave tracking follows the fingertips: a child's wave pivots at the wrist,
  // so the wrist itself barely moves.
  swingX?: number;
  direction = 0;
  swingAt = -Infinity;
  reversals = 0;
  waving = 0;
  waveQuiet = 0;
  waveReady = 0;
  twoSince?: number;
  sideZone = 0;
  sideSince = 0;
  // Body lean (desk mode): where the head sits, compared with where he normally sits.
  leanBase?: number;
  leanSeen = -Infinity;
  leanDir = 0;
  leanAt = 0;
  leanFired = 0;
  leanFar = 0;
  baseline = 0;
  last = -Infinity;
  apart = 0;
  constructor(private game: "road" | "express") {}
  /**
   * Leaning the body moves the head sideways. Returns -1/1 on the frame a lean
   * should change lane, else 0. Holding the lean keeps stepping (road), and a
   * slow-moving "home" position follows him if he shifts in his seat.
   */
  lean(s: Sample, t: number) {
    const m = s.matrix;
    if (!m) return 0;
    // Face transform: column-major keeps translation in 12..14, row-major in 3/7/11.
    const [x, z] = Math.abs(m[14] ?? 0) > 1 ? [m[12], m[14]] : Math.abs(m[11] ?? 0) > 1 ? [m[3], m[11]] : [];
    if (x === undefined || z === undefined) return 0;
    const pos = x / Math.abs(z);
    if (this.leanBase === undefined || t - this.leanSeen > 2000) {
      this.leanBase = pos;
      this.leanDir = 0;
    }
    this.leanSeen = t;
    const off = pos - this.leanBase;
    this.diagnostics.lean(off);
    const far = Math.abs(off) > 0.1;
    if (Math.abs(off) < 0.05) this.leanBase += (pos - this.leanBase) * 0.03;
    if (far) this.leanFar ||= t;
    else this.leanFar = 0;
    // Leaning for a long time means he moved his seat: make that the new home.
    if (far && t - this.leanFar > 5000) {
      this.leanBase = pos;
      this.leanFar = 0;
      this.leanDir = 0;
      return 0;
    }
    // Camera is not mirrored: head moving right in the picture is his left.
    const dir = far ? -Math.sign(off) : 0;
    if (!dir) {
      if (Math.abs(off) < 0.06) this.leanDir = 0;
      return 0;
    }
    if (dir !== this.leanDir) {
      this.leanDir = dir;
      this.leanAt = t;
      this.leanFired = 0;
    }
    const held = t - this.leanAt;
    if (!this.leanFired && held >= 250) {
      this.leanFired = t;
      return dir;
    }
    if (this.game === "road" && this.leanFired && t - this.leanFired >= 1300) {
      this.leanFired = t;
      return dir;
    }
    return 0;
  }
  read(s: Sample, t: number, room: boolean, big: boolean, head: boolean, action: (key: string) => void) {
    const driver = this.engineer.driver;
    const rail = this.game === "express";
    const state = rail ? this.engineer.read(s, t, room, big) : driver.read(s, t, room, head, big);
    const [a, b] = s.hands ?? [];
    if (t - this.last > 700) {
      this.baseline = 0;
      this.direction = 0;
      this.apart = 0;
    }
    const gap =
      a?.[0] && b?.[0] && a[9] && b[9] ? Math.hypot((a[9].x - b[9].x) * s.aspect, a[9].y - b[9].y) : 0;
    if (gap > 0.19) this.apart = t + 700;
    const clap = gap > 0 && gap < 0.135 && t < this.apart;
    const fists =
      gap && s.signs?.filter((g) => g?.categoryName === "Closed_Fist" && g.score > 0.31).length === 2;
    const size = (h: typeof a) => Math.hypot((h[9].x - h[0].x) * s.aspect, h[9].y - h[0].y);
    const span = fists ? Math.min(size(a), size(b)) : 0;
    this.baseline = span ? Math.min(this.baseline || span, span) : 0;
    const push = !!span && span > this.baseline * 1.12;
    const single = !!a?.[0] && !b;
    if (b) this.twoSince ??= t;
    else this.twoSince = undefined;
    if (a?.[0] && (single || t - (this.twoSince ?? t) < 300)) {
      // With two hands in view, follow the one nearest the last swing.
      const hand =
        b && this.swingX !== undefined && Math.abs(tipX(b) - this.swingX) < Math.abs(tipX(a) - this.swingX)
          ? b
          : a;
      const x = tipX(hand),
        reach = Math.max(0.035, 0.3 * handSize(hand, s.aspect));
      if (this.swingX === undefined || t - this.swingAt > 900) {
        this.swingX = x;
        this.swingAt = t;
        this.direction = 0;
        this.reversals = 0;
      }
      const dx = x - this.swingX;
      if (this.direction && Math.sign(dx) === this.direction) {
        // Keep the anchor at the far end of the swing so the way back is measured fully.
        this.swingX = x;
        this.swingAt = t;
      } else if (Math.abs(dx) * s.aspect > reach) {
        if (this.direction) {
          this.reversals++;
          this.waving = t + 700;
        }
        this.direction = Math.sign(dx);
        this.swingX = x;
        this.swingAt = t;
      }
    } else if (!b) {
      this.swingX = undefined;
      this.direction = 0;
      this.reversals = 0;
    }
    this.last = t;
    const wave = t < this.waving;
    const swinging = this.direction !== 0 && t - this.swingAt < 450;
    // Easiest lane move for a small child: hold one hand out to that side.
    // Centre of the picture is for thumb/palm; the outer parts steer. Camera is mirrored.
    let reach = 0;
    const centre = a?.[0] && a[9] && !b ? (a[0].x + a[9].x) / 2 : undefined;
    const zone = room || centre === undefined ? 0 : centre > 0.68 ? -1 : centre < 0.32 ? 1 : 0;
    if (zone && !wave) {
      if (zone !== this.sideZone) {
        this.sideZone = zone;
        this.sideSince = t;
      }
      if (t - this.sideSince >= 400) reach = zone;
    } else if (!zone) this.sideZone = 0;
    const palm =
      state.stop &&
      (room || (!wave && !swinging && !this.sideZone && t >= this.waveQuiet && !clap && !b));
    let point = "point" in state ? Number(state.point) : 0;
    if (!rail && room && s.pose?.[16]) {
      for (const i of [15, 16]) {
        const dx = s.pose[i].x - s.pose[i - 4].x;
        if (Math.abs(dx) > 0.11 && Math.abs(s.pose[i].y - s.pose[i - 4].y) < 0.12) point = -Math.sign(dx);
      }
    } else if (!rail && a?.[8] && a[5]) {
      const dx = (a[8].x - a[5].x) * s.aspect;
      if (Math.abs(dx) > 0.022 && Math.abs(dx) > 1.25 * Math.abs(a[8].y - a[5].y)) point = -Math.sign(dx);
    }
    if (state.stop || state.go || wave || clap || fists) point = 0;
    const lean = room ? 0 : this.lean(s, t);
    const steer = big && state.wheel && Math.abs(state.steer) > 0.38 ? Math.sign(state.steer) : 0;
    if (state.go || clap || fists) reach = 0;
    const lane = point || reach || steer;

    const diagnostics = this.diagnostics;
    function trigger(name: string, key: string, on: boolean, hold = 280, cool = 480) {
      if (!on) return;
      const id = key;
      if (!edges.fire(id, true, t, hold, cool)) return;
      diagnostics.fired(key);
      action(key);
      log(game, name, "action", { ...metrics(s, name), hold: edges.held });
    }
    const edges = this.edges,
      game = this.game;
    trigger(room ? "arms" : "palm", "stop", palm, room ? 280 : 0);
    trigger(room ? (rail ? "pump" : "run") : "thumb", "go", state.go && !palm, room && !rail ? 260 : 0);
    trigger("push", "pump", push && !clap, 90);
    // One wave = one full back-and-forth; keep counting while the hand keeps waving.
    if (this.reversals >= 2 && t >= this.waveReady && !clap) {
      this.reversals = 0;
      this.waveReady = t + 650;
      this.waveQuiet = t + 1200;
      diagnostics.fired("wave");
      action("wave");
      log(game, "wave", "action", metrics(s, "wave"));
    }
    trigger("clap", "lights", clap, 0, 900);
    trigger("mouth", "horn", driver.mouth, 180, 850);
    trigger(
      room ? "jump" : "smile",
      "turbo",
      !palm && (room ? state.turbo : state.smile),
      room ? 0 : 280,
      3500,
    );
    trigger(
      point ? "point" : reach ? "zone" : room ? "lean" : "wheel",
      lane < 0 ? "left" : "right",
      !!lane,
      point ? 70 : reach ? 0 : 240,
    );
    if (lean && !state.go && !palm) {
      diagnostics.fired(lean < 0 ? "left" : "right");
      action(lean < 0 ? "left" : "right");
      log(game, "lean", "action", metrics(s, "lean"));
    }
    diagnostics.sample(game, s, t);
    return state;
  }
}
