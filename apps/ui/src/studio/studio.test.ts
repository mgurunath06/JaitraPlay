import { it, expect } from "vitest";
import { mkdtemp, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gallery } from "../../electron/gallery";
import { remember, undo, region } from "./art";
import { gesture, padKey, slot, steps, tickMs } from "./music";

it("fills the frontmost hit, including nested wheels, or the background", () => {
  expect(region([true, false, true, false], Boolean)).toBe(2);
  expect(region([false, false], Boolean)).toBe(-1);
});
it("undo restores one snapshot per gesture and stops at the first", () => {
  const h: string[] = [];
  remember(h, "blank");
  remember(h, "red car");
  expect(undo(h, "clear")).toBe("red car");
  expect(undo(h, "red car")).toBe("blank");
  expect(undo(h, "blank")).toBe("blank");
});
it("round trips local PNG drawings and rejects paths outside the gallery", async () => {
  const dir = await mkdtemp(join(tmpdir(), "studio-"));
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  const [name] = await gallery(dir, "save", png);
  expect(await gallery(dir, "list")).toEqual([name]);
  expect(await gallery(dir, "read", name)).toEqual([png]);
  await expect(gallery(dir, "delete", "../" + name)).rejects.toThrow();
  await expect(gallery(dir, "save", "data:image/png;base64,AAAA")).rejects.toThrow();
  await gallery(dir, "delete", name);
  expect(await gallery(dir, "list")).toEqual([]);
  await rmdir(dir);
});
it("maps mirrored fingertips and keys to eight pads and claps to drum", () => {
  const sample = { aspect: 1, scores: {}, signs: [{ categoryName: "Pointing_Up", score: 0.9 }] };
  for (let i = 0; i < 8; i++) {
    const hand = Array(21).fill({ x: 1 - ((i % 4) + 0.5) / 4, y: i >= 4 ? 0.7 : 0.3 });
    expect(gesture({ ...sample, hands: [hand] })).toBe(i);
    expect(gesture({ ...sample, hands: [hand, hand] })).toBe(0);
    expect(padKey(String(i + 1))).toBe(i);
  }
  expect(gesture(sample)).toBe(-1);
  expect(padKey("9")).toBe(-1);
});
it("repeats each sixteenth exactly after four bars at 100 bpm", () => {
  expect(steps * tickMs).toBe(9600);
  expect(slot(63)).toBe(63);
  expect(slot(64)).toBe(0);
  expect(slot(129)).toBe(1);
});
