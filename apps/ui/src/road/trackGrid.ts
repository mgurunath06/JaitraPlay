export const icons = ["━", "╰", "🌉", "🚇", "🚉"];
export const labels = ["Straight", "Curve", "Bridge", "Tunnel", "Station"];
export type Layout = Record<number, number>;
export const cells = Array.from({ length: 16 }, (_, i) => i);
export const x = (i: number) => i % 4;
export const y = (i: number) => Math.floor(i / 4);
const distance = (a: number, b: number) => Math.abs(x(a) - x(b)) + Math.abs(y(a) - y(b));
export function isLoop(path: number[]) {
  return (
    path.length >= 4 &&
    new Set(path).size === path.length &&
    path.every((p, i) => cells.includes(p) && distance(p, path[(i + 1) % path.length]) === 1)
  );
}
export function bend(path: number[], i: number) {
  const a = path[(i + path.length - 1) % path.length],
    b = path[(i + 1) % path.length];
  return x(a) !== x(b) && y(a) !== y(b);
}
// Enumerate each simple cycle once, starting at its smallest cell.
const loops: number[][] = [];
function extend(path: number[]) {
  const last = path[path.length - 1];
  if (last > path[1] && isLoop(path)) loops.push(path);
  for (const next of [last + 1, last + 4, last - 1, last - 4]) {
    if (next > path[0] && next < 16 && distance(last, next) === 1 && !path.includes(next))
      extend([...path, next]);
  }
}
for (const start of cells) extend([start]);
loops.sort((a, b) => Math.abs(12 - a.length) - Math.abs(12 - b.length));
export function route(layout: Layout) {
  const entries = Object.entries(layout);
  return loops.find((path) =>
    entries.every(([key, piece]) => {
      const i = path.indexOf(+key);
      return i >= 0 && (piece === 1) === bend(path, i);
    }),
  );
}
export function snap(layout: Layout, cell: number, piece: number) {
  for (const target of [...cells].sort((a, b) => distance(a, cell) - distance(b, cell))) {
    if (target !== cell && target in layout) continue;
    const next = { ...layout, [target]: piece };
    if (route(next)) return next;
  }
  return layout;
}
export function fill(layout: Layout) {
  const path = route(layout)!;
  return Object.fromEntries(path.map((cell, i) => [cell, layout[cell] ?? Number(bend(path, i))])) as Layout;
}
export function shelf(raw: string | null): Layout[] {
  try {
    const items: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(items)) return [];
    return items.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        Object.entries(item).every(([key, v]) => String(+key) === key && typeof v === "number" && icons[v]) &&
        route(item)?.length === Object.keys(item).length,
    );
  } catch {
    return [];
  }
}
export function save(layout: Layout, items: Layout[]) {
  const full = fill(layout);
  return [full, ...items.filter((item) => JSON.stringify(item) !== JSON.stringify(full))];
}
export function scrub(progress: number, delta: number) {
  return delta < 0.009 ? progress : Math.min(1, progress + Math.min(0.12, delta) / 3);
}
