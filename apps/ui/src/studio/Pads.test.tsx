import { act, fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { Pads } from "./Pads";
import { sound } from "./music";
vi.mock("../states/GameCamera", () => ({ GameCamera: () => null }));
vi.mock("./music", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./music")>()),
  sound: vi.fn(),
}));

it("records keyboard and pointer hits and stops playback on request", () => {
  vi.useFakeTimers();
  try {
    render(<Pads />);
    fireEvent.click(screen.getByLabelText("Record loop"));
    fireEvent.keyDown(window, { key: "2" });
    act(() => vi.advanceTimersByTime(300));
    fireEvent.pointerDown(screen.getByLabelText("Cat"));
    act(() => vi.advanceTimersByTime(9299));
    expect(sound).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(1));
    expect(sound).toHaveBeenNthCalledWith(3, 1);
    act(() => vi.advanceTimersByTime(300));
    expect(sound).toHaveBeenNthCalledWith(4, 4);
    fireEvent.click(screen.getByLabelText("Stop loop"));
    act(() => vi.advanceTimersByTime(9600));
    expect(sound).toHaveBeenCalledTimes(4);
  } finally {
    vi.useRealTimers();
  }
});
