import { expect, it } from "vitest";
import { restoreBounds } from "../../electron/bounds";
import { distanceHint } from "./RoomGame";

it("keeps saved bounds visible when a monitor disappears or scaling changes", () => {
  const saved = { x: -1800, y: 50, width: 1200, height: 800 };
  expect(restoreBounds(saved, { x: -1920, y: 0, width: 1920, height: 1080 })).toEqual(saved);
  expect(restoreBounds(saved, { x: 0, y: 0, width: 1280, height: 720 }))
    .toEqual({ x: 0, y: 0, width: 1200, height: 720 });
});

it("distinguishes cropped feet, a distant player and a full body", () => {
  const pose = Array.from({ length: 29 }, () => ({ x: .5, y: .2 }));
  expect(distanceHint([pose])).toMatch(/closer/);
  pose[27].y = pose[28].y = 1;
  expect(distanceHint([pose])).toMatch(/Step back/);
  pose[27].y = pose[28].y = .88;
  expect(distanceHint([pose])).toMatch(/Great spot/);
});
