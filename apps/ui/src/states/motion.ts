import type { Sample } from "../road/drive";
import { fingers, matches } from "./garden";

export function quizGesture(s: Sample, count: number, reversed = false) {
  if (matches(s,"Thumb_Up")) return reversed ? 2 : 1;
  if (matches(s,"Thumb_Down")) return reversed ? 1 : 2;
  const n = fingers(s);
  return n && n <= count ? n : 0;
}

// One brief stable event, then wait for release.
export function edge() {
  let candidate = 0, since = 0, last = -Infinity, fired = false;
  return (value: number, time: number) => {
    if (last + 350 < time || value !== candidate) {
      candidate = value;
      since = time;
    }
    last = time;
    if (!value && time - since >= 120) fired = false;
    if (!value || fired || time - since < 65) return 0;
    fired = true;
    return value;
  };
}

type Pose = NonNullable<Sample["pose"]>;
function visible(p: Pose, ids: number[]) {
  return ids.every(i => p[i] && (p[i].visibility ?? 1) > .4);
}

export function shapeScore(p: Pose, circle: boolean) {
  if (!visible(p,[11,12,13,14,15,16])) return 0;
  const width = Math.abs(p[11].x-p[12].x);
  if (width < .035) return 0;
  const span = (i: number) => Math.abs(p[i].x-p[i+1].x)/width;
  const up = (i: number) => (p[i].y-p[i+4].y)/width;
  const checks = circle
    ? [up(11)>.65, up(12)>.65, span(15)<1.25, span(13)>1.15, span(13)>span(15)]
    : [up(11)>-.45, up(12)>-.45, span(15)>1.9, span(13)>1.25, span(15)>span(13)];
  return checks.filter(Boolean).length/checks.length;
}

export function movement() {
  let prev: Pose = [], last = -Infinity, x = 0, y = 0, lift = 0, cooldown = 0;
  return (p: Pose, t: number) => {
    if (!visible(p,[11,12,23,24])) return;
    const cx = 1-(p[23].x+p[24].x)/2;
    const cy = (p[23].y+p[24].y)/2;
    const size = Math.max(.1, cy-(p[11].y+p[12].y)/2);
    if (t-last > 400) {
      x = cx; y = cy; prev = p; lift = 0;
    }
    if (t-last < 130) return;
    const moving = [11,12,15,16,23,24,27,28].some(i => visible(p,[i]) && visible(prev,[i]) &&
      Math.hypot(p[i].x-prev[i].x,p[i].y-prev[i].y) > size*.12);
    last = t; prev = p;
    if (y-cy > size*.075) lift = t+400;
    const hop = t > cooldown && t < lift && Math.abs(cx-x)>size*.16 ? (cx<x ? 1 : 2) : 0;
    if (hop) { cooldown = t+650; x = cx; lift = 0; }
    x += (cx-x)*.22;
    y += (cy-y)*.2;
    return { moving, hop };
  };
}

export function focusPair(focus: string, round: number) {
  const words = focus.toUpperCase().match(/[A-Z]+/g) ?? ["CAT","BE"];
  const word = words[round % words.length];
  return [word[Math.floor(round/words.length)%word.length],String(word.length)];
}
