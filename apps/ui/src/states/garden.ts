import { fingerCount } from "../camera/gestures";
import type { Sample } from "../road/drive";

// Each pair is a pen position on an 8 by 10 grid. Spaces lift the pen.
const strokes: Record<string, string> = {
  A: "174077 2565",
  B: "17105061625313 5374765717",
  C: "7160301215275776",
  D: "1710406172755617",
  E: "70101777 1363",
  F: "171070 1363",
  G: "71603012152757767444",
  H: "1017 7077 1373",
  I: "2060 4047 2767",
  J: "207075563615",
  K: "1017 701377",
  L: "101777",
  M: "1710447077",
  N: "17107770",
  O: "30211215273757667572615030",
  P: "17105071634313",
  Q: "30211215273757667572615030 4578",
  R: "17105071634313 4377",
  S: "7160301122436476572716",
  T: "1070 4047",
  U: "1015263757667570",
  V: "104770",
  W: "1027436770",
  X: "1077 7017",
  Y: "104470 4447",
  Z: "10701777",
  a: "6453332425375766 6367",
  b: "2027 2433536465573726",
  c: "6353332425375666",
  d: "6453332425375766 6067",
  e: "246453332425375766",
  f: "61503137 1353",
  g: "6453332425375766 6368593928",
  h: "2027 2433536467",
  i: "4141 4347",
  j: "5151 53583928",
  k: "2027 632567",
  l: "303647",
  m: "1317 1423334447 4453637477",
  n: "2327 2433536467",
  o: "43332425375765645343",
  p: "2329 2433536466573726",
  q: "6453332425375766 6369",
  r: "2327 25345363",
  s: "635333244566573726",
  t: "30364756 1353",
  u: "232637576663 6367",
  v: "134773",
  w: "1327456773",
  x: "2367 6327",
  y: "234763 473928",
  z: "23632767",
};

export function tracePath(letter: string) {
  return strokes[letter].split(" ").flatMap((line) => {
    const points = line
      .match(/../g)!
      .map((pair) => ({ x: 10 + 10 * Number(pair[0]), y: 8 + 9 * Number(pair[1]) }));
    return points.flatMap((p, i) => {
      if (!i) return [{ ...p, lift: true }];
      const a = points[i - 1],
        dx = p.x - a.x,
        dy = p.y - a.y;
      const steps = Math.ceil(Math.hypot(dx, dy) / 6);
      return Array.from({ length: steps }, (_, k) => ({
        x: a.x + (dx * (k + 1)) / steps,
        y: a.y + (dy * (k + 1)) / steps,
        lift: false,
      }));
    });
  });
}

export function traceScore(path: ReturnType<typeof tracePath>, index: number, x: number, y: number) {
  while (index < path.length && Math.hypot(path[index].x - x, path[index].y - y) <= 10) index++;
  return index;
}

export function letters(focus: string) {
  return [
    ...new Set((focus.toUpperCase().replace(/[^A-Z]/g, "") + "ABCDEFGHIJKLMNOPQRSTUVWXYZ").split("")),
  ].flatMap((c) => [c, c.toLowerCase()]);
}

export function basket(round: number) {
  const total = (round % 10) + 1;
  return { total, first: total >= 5 ? total - 2 : total };
}

export function fingers(s: Sample) {
  if (!s.world?.length || s.world.some((hand) => hand.length !== 21)) return;
  return s.world.reduce<number>((n, hand) => n + fingerCount(hand), 0);
}

export const poses = [
  ["Thumb_Up", "👍", "thumbs up"],
  ["Open_Palm", "✋", "an open palm"],
  ["Closed_Fist", "✊", "a fist"],
  ["Victory", "✌️", "two fingers like a V"],
  ["Pointing_Up", "☝️", "one finger pointing up"],
  ["wave", "👋", "a wave"],
  ["both", "🙌", "both hands up"],
  ["smile", "😁", "a big smile"],
];

export function matches(s: Sample, name: string) {
  if (name === "smile") return (s.scores.mouthSmileLeft ?? 0) + (s.scores.mouthSmileRight ?? 0) > 0.9;
  if (name === "both")
    return s.hands?.length === 2 && s.hands.every((h) => h[9]?.y < 0.55 && h[9].y < h[0].y);
  return !!s.signs?.some((sign) => sign?.categoryName === name && sign.score >= 0.5);
}

export function waveDetector() {
  let anchor = 0,
    direction = 0,
    last = -Infinity;
  return (sample: Sample, t: number) => {
    const x = sample.hands?.[0]?.[9]?.x;
    if (x === undefined || !matches(sample, "Open_Palm")) return false;
    if (t - last > 850) {
      anchor = x;
      direction = 0;
      last = t;
    }
    if (Math.abs(x - anchor) < 0.08) return false;
    const next = Math.sign(x - anchor);
    const reversed = direction === -next;
    direction = next;
    anchor = x;
    last = t;
    return reversed;
  };
}

export function binaryChoices(items: { label: string; value: string }[]) {
  if (items.length !== 2) return;
  const find = (pattern: RegExp) =>
    items.find((item) => [item.label, item.value].some((v) => pattern.test(v.trim())));
  const yes = find(/^(yes\b|true\b|👍|✅)/i),
    no = find(/^(no\b|false\b|👎|❌)/i);
  if (yes && no && yes !== no) return { yes: yes.value, no: no.value };
}
