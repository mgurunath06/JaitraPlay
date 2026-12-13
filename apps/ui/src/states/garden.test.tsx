import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { camera } from "../road/camera";
import { GardenGame } from "./GardenGame";
import { PlayApp } from "./PlayApp";
import {
  basket,
  binaryChoices,
  fingers,
  letters,
  matches,
  tracePath,
  traceScore,
  waveDetector,
} from "./garden";

vi.mock("../road/camera", () => ({ camera: vi.fn(() => vi.fn()) }));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("keeps one hand worker across letters and resets the guide", () => {
  vi.useFakeTimers();
  const { container } = render(<GardenGame id="letter_trace" home={vi.fn()} />);
  const help = screen.getByRole("button", { name: "Help trace" });
  for (let i = 0; i < 15; i++) fireEvent.click(help);
  expect(container.querySelector("svg")?.textContent).not.toContain("⭐");
  act(() => vi.advanceTimersByTime(2600));
  expect(container.querySelector("svg")?.textContent).toContain("⭐");
  expect(camera).toHaveBeenCalledTimes(1);
  expect(vi.mocked(camera).mock.calls[0][5]).toBe("hands");
});

it("switches to face only for the smile prompt", () => {
  vi.useFakeTimers();
  render(<GardenGame id="mimo_says" home={vi.fn()} />);
  for (let i = 0; i < 7; i++) {
    fireEvent.click(screen.getAllByRole("button")[1]);
    act(() => vi.advanceTimersByTime(3000));
  }
  expect(vi.mocked(camera).mock.calls.map((call) => call[5])).toEqual(["hands", "face"]);
  expect(screen.getByRole("button", { name: "a big smile" })).toBeVisible();
});

it("guides both cases in focus order, accepting nearby marks but not jumps", () => {
  const order = letters("m, b, m");
  expect(order.slice(0, 4)).toEqual(["M", "m", "B", "b"]);
  expect(order).toHaveLength(52);
  for (const letter of order) {
    const p = tracePath(letter);
    expect(traceScore(p, 0, -20, 0)).toBe(0);
    expect(traceScore(p, 0, p[0].x + 5, p[0].y)).toBeGreaterThan(0);
    expect(p.reduce((n, a) => traceScore(p, n, a.x, a.y), 0)).toBe(p.length);
  }
});

it("keeps the last two toys for a second prompt from five onwards", () => {
  expect(basket(0)).toEqual({ first: 1, total: 1 });
  expect(basket(4)).toEqual({ first: 3, total: 5 });
  expect(basket(9)).toEqual({ first: 8, total: 10 });
  expect(basket(10)).toEqual(basket(0));
});

const sample = { aspect: 1, scores: {} };
it("distinguishes absent hands from zero and combines two hands", () => {
  const fist = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const one = fist.map((p, i) => (i >= 5 && i <= 8 ? { ...p, y: i } : p));
  expect(fingers(sample)).toBeUndefined();
  expect(fingers({ ...sample, world: [fist] })).toBe(0);
  expect(fingers({ ...sample, world: [one, one] })).toBe(2);
});

it("requires raised palms for both, a reversal for waves and smile scores for smiles", () => {
  const hand = (x: number) => Array.from({ length: 21 }, (_, i) => ({ x, y: i === 0 ? 0.7 : 0.4 }));
  const palm = (x: number) => ({
    ...sample,
    hands: [hand(x)],
    signs: [{ categoryName: "Open_Palm", score: 0.9 }],
  });
  expect(matches(palm(0.2), "both")).toBe(false);
  expect(matches({ ...sample, hands: [hand(0.2), hand(0.8)] }, "both")).toBe(true);
  expect(matches({ ...sample, scores: { mouthSmileLeft: 0.6, mouthSmileRight: 0.6 } }, "smile")).toBe(true);
  const wave = waveDetector();
  expect(wave(palm(0.2), 0)).toBe(false);
  expect(wave(palm(0.4), 100)).toBe(false);
  expect(wave(palm(0.2), 200)).toBe(true);
});

it.each(["Thumb_Up", "Thumb_Down"])("answers reversed binary choices with held %s", async (sign) => {
  const choices = [
    { value: "n", label: "No", color: null },
    { value: "y", label: "Yes", color: null },
  ];
  expect(binaryChoices([...choices, choices[0]])).toBeUndefined();
  render(
    <PlayApp
      activity={{ activityId: "picture_guess", title: "Pictures", icon: "", description: "" }}
      onBack={vi.fn()}
      questionLoader={async () => ({
        activityId: "picture_guess",
        prompt: "A cat?",
        choices,
        hint: "Meow",
        answer: sign === "Thumb_Up" ? "y" : "n",
        provider: "local",
        kind: "quiz",
        explanation: "Cat!",
      })}
    />,
  );
  await screen.findByText("A cat?");
  const observe = vi.mocked(camera).mock.calls[0][2];
  const s = { ...sample, signs: [{ categoryName: sign, score: 0.9 }] };
  act(() => observe(s, 10));
  expect(screen.queryByRole("status")).toBeNull();
  act(() => observe(s, 270));
  expect(screen.getByRole("status")).toHaveTextContent("Brilliant");
});

it("reveals the number on tap and finishes with one sticker", () => {
  vi.useFakeTimers();
  const sticker = vi.fn();
  window.addEventListener("jaitra:round-complete", sticker);
  render(<GardenGame id="count_drop" home={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Toy 1" }));
  expect(screen.getByText(/🧺 1/)).toBeVisible();
  act(() => vi.advanceTimersByTime(150000));
  expect(sticker).toHaveBeenCalledTimes(1);
  window.removeEventListener("jaitra:round-complete", sticker);
});
