import { Workshop } from "./Workshop";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Express } from "../rail/Express";
import { RoadTrip } from "./RoadTrip";

const mock = vi.hoisted(() => ({
  render: vi.fn(),
  dispose: vi.fn(),
  stop: vi.fn(),
  close: vi.fn(),
  horn: vi.fn(),
}));
vi.mock("./camera", () => ({ camera: () => mock.stop }));
vi.mock("./world", () => ({
  tracks: ["Town Loop", "Hill Run", "Seaside Sprint"],
  paints: ["red", "orange", "purple", "blue"],
  world: () => mock,
}));
vi.mock("./sound", () => ({
  sound: () => ({
    ...mock,
    lullaby: vi.fn(),
    whoosh: vi.fn(),
    note: vi.fn(),
    update: vi.fn(),
    resume: vi.fn(),
  }),
}));
vi.mock("../components/mimo", () => ({ speakMimo: vi.fn() }));

it("drives without a camera, remembers paint and releases resources", () => {
  vi.useFakeTimers();
  try {
    const view = render(<RoadTrip home={vi.fn()} unlocked={false} />);
    expect(screen.queryByLabelText("Paint 3")).toBeNull();
    fireEvent.click(screen.getByLabelText("Paint 2"));
    expect(localStorage.getItem("road.paint")).toBe("2");
    fireEvent.keyDown(window, { code: "ArrowUp" });
    fireEvent.keyDown(window, { code: "KeyH" });
    vi.advanceTimersByTime(300);
    expect(mock.horn).toHaveBeenCalledOnce();
    expect(mock.render.mock.calls.at(-1)?.[1]).toBeGreaterThan(0);
    view.unmount();
    expect(mock.stop).toHaveBeenCalledOnce();
    expect(mock.dispose).toHaveBeenCalledOnce();
    expect(mock.close).toHaveBeenCalledOnce();
  } finally {
    localStorage.removeItem("road.paint");
    vi.useRealTimers();
  }
});

it.each([RoadTrip, Express])("accepts one tap or key per speed or lane change", (Game) => {
  vi.useFakeTimers();
  mock.render.mockClear();
  const view = render(<Game home={vi.fn()} unlocked={false} />);
  try {
    fireEvent.click(screen.getByLabelText("go"));
    fireEvent.click(screen.getByLabelText("go"));
    fireEvent.keyDown(window, { code: "ArrowDown" });
    fireEvent.keyDown(window, { code: "ArrowUp", repeat: true });
    fireEvent.click(screen.getByLabelText("right"));
    vi.advanceTimersByTime(300);
    const model = mock.render.mock.calls.at(-1)?.[13];
    expect(model.target).toBe(20);
    expect(model.lane).toBe(1);
    fireEvent.click(screen.getByLabelText("turbo"));
    expect(model.target).toBe(40);
    fireEvent.click(screen.getByLabelText("stop"));
    expect(model.target).toBe(0);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});

it("awards just one sticker for a keyboard wash", () => {
  vi.useFakeTimers();
  const earned = vi.fn();
  window.addEventListener("jaitra:round-complete", earned);
  const view = render(<Workshop wash unlocked home={vi.fn()} />);
  try {
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("progressbar")).toBeTruthy();
    for (let i = 0; i < 32; i++) fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(earned).toHaveBeenCalledOnce();
    expect(screen.queryByRole("progressbar")).toBeNull();
  } finally {
    window.removeEventListener("jaitra:round-complete", earned);
    view.unmount();
    vi.useRealTimers();
  }
});

it("reopens a shelf track and rides its path by car", () => {
  const game = <Workshop wash={false} unlocked home={vi.fn()} />;
  const first = render(game);
  fireEvent.click(screen.getByLabelText("Bridge"));
  fireEvent.click(screen.getByLabelText("Place 1"));
  fireEvent.click(screen.getByLabelText("Complete"));
  first.unmount();
  const second = render(game);
  try {
    fireEvent.click(screen.getByLabelText("Track 1"));
    fireEvent.click(screen.getByLabelText("Car"));
    expect(second.container.querySelector(".board animateMotion")?.getAttribute("path")).toMatch(/^M.*Z$/);
    expect(second.container.querySelector(".board")?.textContent).toContain("🌉");
  } finally {
    second.unmount();
    localStorage.removeItem("road.tracks");
  }
});

it("starts a gentle night ride without requiring a gesture", () => {
  vi.useFakeTimers();
  const view = render(<RoadTrip night home={vi.fn()} unlocked={false} />);
  try {
    fireEvent.click(screen.getByLabelText("Wind down"));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const frame = mock.render.mock.calls.at(-1)!;
    expect(frame[1]).toBeGreaterThan(0);
    expect(frame[3]).toBeLessThanOrEqual(10);
    expect(frame[10]).toBe(false);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
