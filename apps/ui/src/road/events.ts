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
    if (!a || t - a.last > 140) {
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

  wrist = 0;
  direction = 0;
  moved = -Infinity;
  waving = 0;
  baseline = 0;
  last = -Infinity;
  apart = 0;
  constructor(private game: "road" | "express") {}
  read(s: Sample, t: number, room: boolean, big: boolean, head: boolean, action: (key: string) => void) {
    const driver = this.engineer.driver;
    const rail = this.game === "express";
    const state = rail ? this.engineer.read(s, t, room, big) : driver.read(s, t, room, head, big);
    const [a, b] = s.hands ?? [];
    if (t - this.last > 350) {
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
    if (a?.[0] && !b) {
      if (t - this.last > 350 || t - this.moved > 550) {
        this.wrist = a[0].x;
        this.direction = 0;
        this.moved = t;
      }
      const dx = a[0].x - this.wrist;
      if (Math.abs(dx) > 0.05) {
        if (this.direction === -Math.sign(dx)) this.waving = t + 550;
        this.direction = Math.sign(dx);
        this.wrist = a[0].x;
        this.moved = t;
      }
    } else this.direction = 0;
    this.last = t;
    const wave = t < this.waving;
    const palm = state.stop && (room || (!wave && !clap && !b));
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
    const roll = s.matrix ? Math.atan2(s.matrix[1], s.matrix[0]) : 0;
    const tilt = Math.abs(roll) > 0.19 ? Math.sign(roll) : 0;
    const steer = big && state.wheel && Math.abs(state.steer) > 0.38 ? Math.sign(state.steer) : 0;
    const lane = point || tilt || steer;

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
    trigger("wave", "wave", wave, 0, 1100);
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
      point ? "point" : tilt ? "head" : room ? "lean" : "wheel",
      lane < 0 ? "left" : "right",
      !!lane,
      point ? 70 : 240,
    );
    diagnostics.sample(game, s, t);
    return state;
  }
}
