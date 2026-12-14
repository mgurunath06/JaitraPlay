import { it, expect, vi } from "vitest";
import { Controls } from "./events";
import { Cruise } from "./cruise";
import { trackX } from "../rail/journey";
vi.mock("../components/mimo", () => ({ speakMimo: vi.fn() }));
vi.mock("../camera/tuning", () => ({ log: vi.fn(), metrics: () => ({}) }));
it.each(["road", "express"] as const)(
  "fires once, cruises through a dropout and re-arms after release in %s",
  (game) => {
    const controls = new Controls(game),
      c = new Cruise(game === "express");
    function read(t: number, sign: string) {
      controls.read(
        { aspect: 1, scores: {}, signs: sign ? [{ categoryName: sign, score: 0.51 }] : [] },
        t,
        false,
        false,
        false,
        (k) => c.action(k, t),
      );
      c.advance(0.05, t);
    }
    for (let i = 0; i < 80; i++) read(i * 50, i < 30 ? "Thumb_Up" : "");
    expect(c.target).toBe(20);
    expect(c.speed).toBe(20);
    for (let i = 80; i < 90; i++) read(i * 50, "Thumb_Up");
    expect(c.target).toBe(40);
    for (let i = 90; i < 100; i++) read(i * 50, "Open_Palm");
    expect(c.target).toBe(0);
  },
);
it("steps, pumps, limits nitro to a gear and caps both dashboards at 220", () => {
  for (const rail of [false, true]) {
    const c = new Cruise(rail);
    c.action("pump", 0);
    c.action("go", 1);
    expect(c.target).toBe(60);
    c.action("turbo", 2);
    expect(c.target).toBe(80);
    expect(c.action("turbo", 500)).toBe(false);
    for (let i = 0; i < 10; i++) c.action("go", 600 + i);
    expect(c.target).toBe(220);
    expect(c.advance(0.05, 700)).toBeLessThan(12);
    for (let i = 1; i < 600; i++) c.advance(1 / 60, 700 + i * 16);
    expect(c.speed).toBe(220);
    c.action("slow", 11000);
    expect(c.target).toBe(200);
    c.action("stop", 12000);
    c.advance(0.05, 12050);
    expect(c.speed).toBeGreaterThan(0);
  }
});
it("bounds car lanes and interpolates the selected track through the switch", () => {
  const c = new Cruise();
  c.action("right", 0);
  c.action("right", 100);
  c.advance(0.05, 150);
  expect(c.lane).toBe(1);
  expect(c.x).toBeGreaterThan(0);
  expect(c.x).toBeLessThan(3.15);
  expect([200, 216, 232].map((n) => trackX(n, 1, -1, 200))).toEqual([-2.4, 0, 2.4]);
});
it("awards one persistent unlock per completed goal", () => {
  const c = new Cruise();
  const old = c.rewards;
  c.buses = 3;
  c.missions(100, false);
  c.missions(200, false);
  expect(new Cruise(true).rewards).toBe(old + 1);
  localStorage.removeItem("drive.sticker.🚌3");
  localStorage.removeItem("drive.rewards");
});

it("uses a short mirrored flick or a sustained head tilt without auto-repeat", () => {
  const ctrl = new Controls("road"),
    action = vi.fn();
  const hand = Array.from({ length: 9 }, () => ({ x: 0.45, y: 0.5 }));
  hand[8].x = 0.41;
  for (const t of [0, 80, 100, 170])
    ctrl.read({ aspect: 1, hands: [hand], scores: {} }, t, false, false, false, action);
  // A head tilt alone no longer steers.
  for (let t = 500; t < 1450; t += 50)
    ctrl.read({ aspect: 1, matrix: [0.97, -0.25], scores: {} }, t, false, false, false, action);
  expect(action.mock.calls).toEqual([["right"]]);
});
it("distinguishes a two-fist push from closing the gap to clap", () => {
  const ctrl = new Controls("express"),
    action = vi.fn();
  for (let t = 0; t < 800; t += 50) {
    const hands = [0.3, t < 500 ? 0.7 : 0.38].map((x) =>
      Array.from({ length: 21 }, (_, i) => ({ x, y: i === 9 ? (t < 150 ? 0.56 : 0.58) : 0.5 })),
    );
    ctrl.read(
      { aspect: 1, hands, signs: hands.map(() => ({ categoryName: "Closed_Fist", score: 0.5 })), scores: {} },
      t,
      false,
      false,
      false,
      action,
    );
  }
  expect(action.mock.calls).toEqual([["pump"], ["lights"]]);
});

it.each(["road", "express"] as const)("fires at 60 percent despite missing frames in %s", game => {
  const controls = new Controls(game), action = vi.fn();
  const read = (t: number, categoryName: string, score = 0.3) =>
    controls.read({aspect: 1, scores: {}, signs: [{categoryName: "None", score: 0}, {categoryName, score}]},
      t, false, false, false, action);
  expect(read(0, "Thumb_Up").thumb).toBe(true);
  for (let i = 1; i < 10; i++) read(i * 30, i % 5 < 3 ? "Thumb_Up" : "");
  expect(action).not.toHaveBeenCalled();
  read(300, "Thumb_Up");
  expect(action).toHaveBeenCalledWith("go");
  for (let t = 330; t <= 900; t += 30) read(t, "Closed_Fist", 1);
  for (let t = 930; t <= 1500; t += 30) read(t, "Open_Palm", 1);
  expect(action.mock.calls).toEqual([["go"], ["stop"]]);
});

it("prompts once after four hand-free seconds", () => {
  const c = new Controls("road"), sample = {scores: {}, aspect: 1};
  expect(c.needsHint(sample, 0)).toBe(false);
  expect(c.needsHint({...sample, hands:[[]]}, 3000)).toBe(false);
  expect(c.needsHint(sample, 4000)).toBe(false);
  expect(c.needsHint(sample, 7999)).toBe(false);
  expect(c.needsHint(sample, 8000)).toBe(true);
  expect(c.needsHint(sample, 13000)).toBe(false);
});

const handAt = (x: number, spread = 0) =>
  Array.from({ length: 21 }, (_, i) => ({
    x: [8, 12, 16, 20].includes(i) ? x + spread : x,
    y: i === 12 || i === 9 ? 0.3 : 0.5,
  }));
it("counts each back-and-forth of a wrist-pivot wave and never stops the car meanwhile", () => {
  const ctrl = new Controls("road"),
    action = vi.fn();
  // Wrist stays put; only the fingertips swing.
  for (let t = 0; t < 2600; t += 50) {
    const swing = [-0.07, 0.07][Math.floor(t / 200) % 2];
    ctrl.read(
      { aspect: 1, hands: [handAt(0.5, swing)], signs: [{ categoryName: "Open_Palm", score: 0.9 }], scores: {} },
      t, false, false, false, action,
    );
  }
  const keys = action.mock.calls.map(([k]) => k);
  expect(keys.filter((k) => k === "wave").length).toBeGreaterThanOrEqual(3);
  expect(keys).not.toContain("stop");
});
it("changes lane when a hand is held out to one side, once per reach", () => {
  const ctrl = new Controls("road"),
    action = vi.fn();
  const read = (t: number, x: number) =>
    ctrl.read({ aspect: 1, hands: [handAt(x)], scores: {} }, t, false, false, false, action);
  for (let t = 0; t <= 1000; t += 50) read(t, 0.85); // mirrored: child's left
  for (let t = 1050; t <= 1400; t += 50) read(t, 0.5);
  for (let t = 1450; t <= 2200; t += 50) read(t, 0.15);
  expect(action.mock.calls).toEqual([["left"], ["right"]]);
});

const head = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, -50, 1];
it.each(["road", "express"] as const)("changes lane or track when he leans his body in %s", (game) => {
  const ctrl = new Controls(game),
    action = vi.fn();
  const read = (t: number, x: number) =>
    ctrl.read({ aspect: 1, matrix: head(x), scores: {} }, t, false, false, false, action);
  for (let t = 0; t < 1000; t += 50) read(t, 0); // sitting straight sets home
  for (let t = 1000; t < 1500; t += 50) read(t, 8); // head moves right in picture = his left
  expect(action.mock.calls).toEqual([["left"]]);
  for (let t = 1500; t < 2000; t += 50) read(t, 0);
  for (let t = 2000; t < 2500; t += 50) read(t, -8);
  expect(action.mock.calls).toEqual([["left"], ["right"]]);
  // Small sways while sitting don't change lane.
  for (let t = 2500; t < 4000; t += 50) read(t, Math.sin(t / 200) * 2);
  expect(action.mock.calls.length).toBe(2);
});
it("keeps stepping lanes while he stays leaned on the road", () => {
  const ctrl = new Controls("road"),
    action = vi.fn();
  for (let t = 0; t < 1000; t += 50)
    ctrl.read({ aspect: 1, matrix: head(0), scores: {} }, t, false, false, false, action);
  for (let t = 1000; t < 2700; t += 50)
    ctrl.read({ aspect: 1, matrix: head(-8), scores: {} }, t, false, false, false, action);
  expect(action.mock.calls).toEqual([["right"], ["right"]]);
});
