import { it, expect } from "vitest";
import { Engineer, Journey, offset, station, trainKey } from "./journey";
it("waits at a fork and retries without losing distance", () => {
  const train = new Journey(),
    task = station(0, "m, b");
  expect(task.icons).toEqual(["A", "M"]);
  expect(train.choose(1, task)).toBeUndefined();
  train.advance(390);
  expect(train.choose(-1, task)).toBe("retry");
  train.advance(10);
  expect(train.distance).toBe(360);
  expect(train.choose(1, task)).toBe("chosen");
  expect(train.choose(-1, task)).toBeUndefined();
  expect(train.advance(70)).toBe(true);
  expect(offset(train.distance)).toBe(6);
  expect(offset(480)).toBe(0);
});
it("boards exactly the requested passengers only after arriving", () => {
  const train = new Journey(),
    task = station(1, "");
  expect(train.board(task)).toBeUndefined();
  train.advance(360);
  train.choose(-1, task);
  train.advance(60);
  expect(Array.from({ length: 4 }, () => train.board(task))).toEqual([1, 2, 3, 4]);
  train.depart();
  expect(train.boarded).toBe(0);
  expect(train.fork).toBe(1800);
});
it("uses picture choices from the bank and falls back offline", () => {
  expect(station(2, "").prompt).toContain("cat");
  expect(
    station(2, "", {
      activityId: "rhyme_time",
      answer: "sun",
      choices: [
        { label: "🐶 dog", value: "dog", color: null },
        { label: "☀️ sun", value: "sun", color: null },
      ],
      prompt: "What rhymes with fun?",
      provider: "local",
      explanation: "",
      hint: "",
    }).icons,
  ).toEqual(["☀️", "🐶"]);
  expect(station(3, "").icons).toEqual(["🔴", "🟢"]);
});
it("supports all keyboard controls without a camera", () => {
  expect(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW"].map(trainKey)).toEqual([
    "go",
    "slow",
    "left",
    "right",
    "horn",
  ]);
});
it("mirrors a partial pointing hand", () => {
  const hand = Array.from({ length: 9 }, () => ({ x: 0.4, y: 0.4 }));
  hand[8].x = 0.34;
  expect(new Engineer().read({ hands: [hand], scores: {}, aspect: 1 }, 100, false, false).point).toBe(1);
});
it("requires alternating piston strokes and stops with two raised hands", () => {
  const driver = new Engineer();
  const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  const read = (t: number) => driver.read({ pose, scores: {}, aspect: 1 }, t, true, false);
  pose[15].y = 0.7;
  expect(read(0).go).toBe(false);
  pose[16].y = 0.8;
  expect(read(250).go).toBe(true);
  pose[15].y = pose[16].y = 0.2;
  expect(read(500).stop).toBe(true);
});

it("holds each platform and ends at the home turntable after both routes", () => {
  const train = new Journey();
  for (const index of [0, 1]) {
    const task = station(index, "B");
    train.advance(2000);
    expect(train.waiting).toBe(true);
    train.choose(index === 0 ? 1 : -1, task);
    expect(train.advance(65)).toBe(true);
    const platform = train.distance;
    expect(train.advance(300)).toBe(false);
    expect(train.distance).toBe(platform);
    train.depart();
  }
  train.advance(3000);
  expect(train.distance).toBe(2880);
  expect(train.waiting).toBe(false);
});
