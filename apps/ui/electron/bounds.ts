import type { Rectangle } from "electron";

export function restoreBounds(saved: Rectangle, area: Rectangle): Rectangle {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  if (![saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger)) throw new Error("Invalid bounds");
  const width = clamp(saved.width, 960, area.width);
  const height = clamp(saved.height, 540, area.height);
  return {
    width, height,
    x: clamp(saved.x, area.x, area.x + area.width - width),
    y: clamp(saved.y, area.y, area.y + area.height - height),
  };
}
