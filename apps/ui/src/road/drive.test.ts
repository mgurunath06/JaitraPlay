import { it, expect, vi } from "vitest";
import { Driver, gate, gateHit, keys, Lap, thumbSeen, wheel } from "./drive";
const hand = (x: number, y: number) => Array.from({ length: 21 }, () => ({ x, y }));
it("mirrors palm centres independently of hand order and aspect", () => {
  expect(wheel([hand(0.25, 0.6), hand(0.75, 0.1)], 2)).toBeCloseTo(Math.atan(0.5));
  expect(wheel([hand(0.75, 0.1), hand(0.25, 0.6)], 2)).toBeCloseTo(Math.atan(0.5));
  expect(wheel([hand(0.25, 0.6)], 1)).toBeUndefined();
});
it("debounces mouth and requires a continuous smile and cooldown", () => {
  const d = new Driver();
  const sample = (t: number, jaw = 0.7) =>
    d.read(
      { aspect: 1, scores: { jawOpen: jaw, mouthSmileLeft: 0.8, mouthSmileRight: 0.8 } },
      t,
      false,
      false,
      false,
    );
  expect(sample(0).horn).toBe(true);
  expect(sample(50).horn).toBe(false);
  for (let t = 100; t < 300; t += 100) expect(sample(t).turbo).toBe(false);
  expect(sample(300).turbo).toBe(true);
  expect(sample(400).turbo).toBe(false);
  expect(sample(5000).turbo).toBe(false);
});
it("maps manual driving keys", () => {
  expect(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyH"].map(keys)).toEqual([
    "left",
    "right",
    "go",
    "slow",
    "turbo",
    "horn",
  ]);
});
it("matches focus and permits retries", () => {
  expect(gate("m, b", false)).toEqual(["M", "A"]);
  expect(gate("", true)[1]).toBe("3");
  expect(gateHit(-1, true)).toBe(false);
  expect(gateHit(2, true)).toBe(true);
});
it("awards one sticker per completed lap", () => {
  const lap = new Lap(),
    reward = vi.fn();
  for (let i = 0; i < 160 * 60; i++) lap.advance(20, 1 / 60, reward);
  expect(lap.finished).toBe(true);
  expect(reward).toHaveBeenCalledOnce();
});

it("recognizes an upright extended thumb with four curled fingers on either hand", () => {
  const p = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  p[3].y = -1;
  p[4].y = -2;
  for (const tip of [8, 12, 16, 20]) {
    p[tip - 2].x = 1;
    p[tip - 1].x = 1;
    p[tip - 1].z = 1;
    p[tip].z = 1;
  }
  const seen = (categoryName: string) => thumbSeen({
    scores: {}, aspect: 1, world: [[], p], signs: [{categoryName:"None", score:0}, {categoryName, score:0.2}],
  });
  expect(seen("None")).toBe(true);
  expect(seen("Closed_Fist")).toBe(false);
  expect(seen("Open_Palm")).toBe(false);
  p[4].y = 2;
  expect(seen("None")).toBe(false);
  p[4].y = -2;
  p[7] = {x:2, y:0, z:0};
  p[8] = {x:3, y:0, z:0};
  expect(seen("None")).toBe(false);
});
it("honks for a child's smaller open mouth or an ooh, but not for a laugh", () => {
  const read = (d: Driver, t: number, scores: Record<string, number>) =>
    d.read({ aspect: 1, scores }, t, false, false, false);
  const a = new Driver();
  read(a, 0, { jawOpen: 0.34 });
  expect(a.mouth).toBe(true);
  const b = new Driver();
  read(b, 0, { mouthFunnel: 0.5 });
  expect(b.mouth).toBe(true);
  const c = new Driver();
  read(c, 0, { jawOpen: 0.35, mouthSmileLeft: 0.8, mouthSmileRight: 0.8 });
  expect(c.mouth).toBe(false);
  expect(keys("KeyW")).toBe("wave");
});
