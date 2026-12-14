import { trackX } from "./journey";
export interface Railway {
  from?: number;
  crossover?: number;
  engine?: number;
  boarding: number;
  side: number;
  cars: number;
  labels: string[];
  platform: number;
  waiting: number;
  wave: boolean;
  spin: number;
}
type Draw = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  shape?: number,
  roll?: number,
  yaw?: number,
  pitch?: number,
) => void;
type Sign = (label: string, x: number, y: number, z: number, w: number, h: number, bg?: string) => void;
export function railway(
  r: Railway,
  draw: Draw,
  sign: Sign,
  X: (n: number) => number,
  Y: (n: number) => number,
  s: number,
  t: number,
  still: boolean,
  body: string,
  electric: boolean,
  beep: boolean,
  tunnel: boolean,
  shine: boolean,
) {
  const navy = "#253957",
    gold = "#ffbe37",
    cream = "#fff4ce";
  for (let n = Math.floor(s / 2) * 2 - 16; n < s + 140; n += 2) {
    const z = s - n,
      y = Y(n);
    if (n % 400 === 350) {
      draw(X(n), y + 0.16, z, 26, 0.08, 5, "#526378");
      for (const a of [-1, 1]) {
        draw(X(n) + a * 8, y + 0.92, z, 4, 1.4, 2, beep ? gold : "#df4a63", 3);
        draw(X(n) + a * 8, y + 1.75, z, 2.5, 0.8, 1.9, navy, 3);
        draw(X(n) + a * 5, y + 1, z, 0.3, 0.4, 5, cream);
      }
    }
    const pitch = Math.atan((Y(n + 1) - Y(n - 1)) / 2);
    for (const side of [-1, 1]) {
      const path = (p: number) => X(p) + trackX(p, side);
      const c = path(n),
        yaw = -Math.atan((path(n + 1) - path(n - 1)) / 2);
      draw(c, y + 0.16, z, 3.6, 0.18, 0.55, "#92523e", 0, 0, yaw);
      for (const a of [-1, 1])
        draw(c + a * 1.04, y + 0.27, z, 0.17, 0.17, 2.12 / Math.cos(yaw), "#cad3dd", 0, 0, yaw, pitch);
      const switched = r.crossover !== undefined && n >= r.crossover && n - r.crossover < 32;
      const at = switched ? r.crossover! : n >= 360 && n < 392 ? 360 : Math.floor(n / 200) * 200;
      if (n - at < 32 && (switched || at !== 400)) {
        const cross = (v: number) => X(v) + trackX(v, side, -side, at);
        for (const a of [-1, 1])
          draw(
            cross(n) + a * 1.04,
            y + 0.28,
            z,
            0.15,
            0.16,
            2.55,
            "#cecccc",
            0,
            0,
            -Math.atan((cross(n + 1) - cross(n - 1)) / 2),
          );
      }
      if (n === r.platform) {
        const u = c + side * 3.7;
        draw(c + side * 1.9, y + 1.8, z - 5, 0.18, 3.6, 0.18, navy);
        draw(c + side * 1.9, y + 3.6, z - 5, 0.45, 0.45, 0.45, r.side === side ? "#42ff89" : "#ff3636", 1);
        draw(u, y + 0.42, z, 4, 0.85, 12, cream);
        for (const dz of [-4, 4]) draw(u + side, y + 2.5, z + dz, 0.4, 5, 0.4, navy);
        draw(u, y + 5, z, 5, 0.55, 12, "#e94852");
        sign(r.labels[side === 1 ? 1 : 0], u, y + 4, z + 4, 3, 2);
        for (let j = 0; j < r.waiting; j++) {
          const walk = r.side === side && !still && j === r.waiting - 1 ? r.boarding : 0;
          const px = u - side * (1 + walk * 1.8),
            pz = z + (3 - j * 1.6) * (1 - walk);
          draw(px, y + 1.45, pz, 0.72, 1, 0.65, j % 2 ? gold : "#16bdaf");
          draw(px, y + 2.3, pz, 0.53, 0.54, 0.53, "#ffbf91", 1);
          for (const a of [-1, 1]) draw(px + a * 0.2, y + 2.36, pz + 0.47, 0.06, 0.09, 0.06, navy, 1);
          draw(
            px - side * 0.52,
            y + 1.98,
            pz,
            0.18,
            0.85,
            0.2,
            "#ffbf91",
            0,
            side * (0.6 + (r.wave && !still ? 0.55 * Math.sin(t * 0.012) : 0)),
          );
        }
      }
    }
  }
  const path = (n: number) => X(n) + trackX(n, r.side, r.from, r.crossover);
  const rival = (s * 0.53) % 400;
  if (rival > 10 && rival < 130 && Math.abs(s - (r.crossover ?? -100)) > 45) {
    for (let i = 0; i < 4; i++) {
      const n = s + 100 - rival - i * 5,
        u = X(n) + trackX(n, -r.side),
        z = s - n;
      draw(u, Y(n) + 1.65, z, 2.65, 2.7, 4.9, "#18bfab", 3);
      draw(u, Y(n) + 2.1, z, 2.7, 0.8, 4.95, navy, 3);
      draw(u, Y(n) + 0.65, z, 2.5, 0.67, 4.6, "#252940");
      if (!i) sign(r.wave || beep ? "👋" : "🙂", u, Y(n) + 3.8, z, 2, 2, "transparent");
    }
  }
  const angle = r.spin * Math.PI * 2;
  if (s > 2760) {
    const z = s - 2880;
    const home = X(2880) + trackX(2880, r.side);
    draw(home, Y(2880) + 0.14, z, 3.4, 0.4, 3.4, navy, 1);
    draw(home, Y(2880) + 0.38, z, 3.4, 0.32, 5.4, gold, 0, 0, angle);
    sign("🏠", home, Y(2880) + 5, z - 9, 6, 5, "transparent");
  }
  for (let i = 0; i <= r.cars; i++) {
    const n = s - i * 4.4,
      c = path(n),
      y = Y(n);
    const yaw = (i ? 0 : angle) - Math.atan((path(n + 1) - path(n - 1)) / 2);
    const part: Draw = (x, h, z, w, b, d, color, shape = 0) =>
      draw(
        c + x * Math.cos(yaw) + z * Math.sin(yaw),
        y + h,
        s - n + z * Math.cos(yaw) - x * Math.sin(yaw),
        w,
        b,
        d,
        color,
        shape,
        0,
        yaw,
      );
    part(0, 0.98, 0, 2.65, 0.54, 4.25, navy);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        part(a * 1.12, 0.8, b * 1.3, 0.32, 0.54, 0.54, "#ea4048", 1);
        part(a * 1.4, 0.8, b * 1.3, 0.08, 0.25, 0.25, gold, 1);
      }
    if (i) {
      part(0, 1.55, 0, 2.5, 1, 4, body);
      part(0, 2.25, 0, 2.35, 0.7, 3.8, "#a7edfa");
      part(0, 2.7, 0, 2.65, 0.25, 4, cream);
      for (const z of [-1.7, 0, 1.7]) part(0, 2.25, z, 2.48, 0.8, 0.14, body);
      continue;
    }
    if (electric) {
      const bullet = r.engine === 2;
      part(0, 1.93, 0, 2.65, 1.98, 4.2, cream, 3);
      part(0, 2.27, 0, 2.7, 0.86, 4.26, navy, 3);
      part(0, 1.53, 0, 2.71, 0.34, 4.28, body, 3);
      if (bullet) {
        part(0, 1.57, -2, 1.3, 0.89, 2.6, cream, 1);
        part(0, 2.25, -1.65, 1.17, 0.61, 1.72, navy, 1);
        part(0, 2.93, 0, 2.28, 0.18, 3.8, body, 3);
      } else {
        part(0, 3.02, 0, 2.4, 0.3, 4.1, body, 3);
        for (const a of [-1, 1]) part(a * 0.52, 3.4, 0, 0.12, 0.8, 0.12, navy);
        part(0, 3.83, 0, 1.9, 0.14, 0.17, gold);
      }
    } else {
      part(0, 1.91, -0.7, 1.13, 0.93, 1.6, body, 1);
      for (const z of [-1.4, -0.65]) part(0, 1.92, z, 1.13, 0.92, 0.115, gold, 1);
      part(0, 2.08, 1, 2.52, 1.95, 1.85, body);
      part(0, 2.5, 1, 2.58, 0.85, 1.9, navy);
      part(0, 3.14, 1, 2.9, 0.29, 2.14, gold, 3);
      for (const a of [-1, 1]) {
        part(a * 1.16, 2.5, 1, 0.18, 1.05, 2, body);
        part(a * 1.3, 2.52, 1, 0.05, 0.65, 0.11, gold);
      }
      part(0, 2.5, 1.96, 0.09, 0.89, 0.08, gold);

      part(0, 2.7, -1.35, 0.58, 1.45, 0.58, navy);
      part(0, 3.38, -1.35, 0.9, 0.33, 0.9, gold);
    }
    for (const a of [-1, 1]) part(a * 0.89, 1.37, 1.96, 0.21, 0.2, 0.1, cream, 1);
    if (tunnel) part(0, 0.42, -5, 1.8, 0.08, 3, "#fff2a4", 1);
    sign("JAITRA", c + Math.sin(yaw) * 2, 1.64, 2.25, 1.45, 0.46);
    if (!still)
      for (let j = 0; j < 16; j++) {
        const k = (t * 0.00072 + j / 16) % 1;
        if (!electric)
          part(
            Math.sin(j) * k * 0.75,
            3.5 + k * 3,
            -1.35 + k * 3,
            0.18 + 0.36 * k,
            0.23 + k * 0.25,
            0.2 + k * 0.3,
            beep ? "white" : "#e1e4ea",
            1,
          );
        if (shine || beep)
          part((j % 2 ? 1 : -1) * (1.6 + k), 1 + k * 3, 1, 0.14, 0.14, 0.14, shine ? gold : "white", 1);
      }
  }
}
