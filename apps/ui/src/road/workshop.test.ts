import { expect, it } from "vitest";
import { bend, fill, isLoop, route, save, scrub, shelf, snap } from "./trackGrid";

it("snaps a straight away from an impossible corner and keeps the bridge", () => {
  const placed = snap({ 5: 2 }, 0, 0);
  expect(placed).toEqual({ 1: 0, 5: 2 });
  const full = fill(snap(placed, 0, 1));
  const path = route(full)!;
  expect(isLoop(path)).toBe(true);
  path.forEach((p, i) => expect(full[p] === 1).toBe(bend(path, i)));
  expect(full[5]).toBe(2);
});
it("rejects gaps, wrapping rows, retracing and open ends", () => {
  expect(isLoop([0, 1, 5, 4])).toBe(true);
  for (const path of [
    [0, 2, 6, 4],
    [3, 4, 8, 7],
    [0, 1, 0, 4],
    [0, 1, 5, 6],
  ])
    expect(isLoop(path)).toBe(false);
  expect(route({ 0: 0 })).toBeUndefined();
});
it("ignores jitter, limits jumps and fills with repeated strokes", () => {
  expect(scrub(0, 0.004)).toBe(0);
  expect(scrub(0, 1)).toBeCloseTo(0.04);
  let value = 0;
  for (let i = 0; i < 40; i++) value = scrub(value, 0.1);
  expect(value).toBe(1);
});
it("restores distinct complete tracks and skips corrupt saves", () => {
  const first = save({ 1: 3 }, []);
  const both = save({ 4: 4 }, first);
  expect(shelf(JSON.stringify([...both, { 1: 1 }, { 5: 99 }, null]))).toEqual(both);
  expect(save(both[0], both)).toEqual(both);
  expect(shelf("{")).toEqual([]);
});
