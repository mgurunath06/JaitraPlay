import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ModelPicker } from "./ModelPicker";

it("lists sizes, explains fallback and saves only after a full hold", async () => {
  const info = {
    models: { "qwen3:1.7b": 1350000000, other: 2000000000 },
    preferred: "qwen3:4b", active: "qwen3:1.7b", default: "qwen3:4b", maxBytes: 3e9,
  };
  const previous = window.jaitra;
  const aiModel = vi.fn(async (name?: string) => name ? {...info, preferred: name, active: name} : info);
  window.jaitra = { ...previous, aiModel } as Window["jaitra"];
  try {
    render(<ModelPicker />);
    await screen.findByText("Active model: qwen3:1.7b");
    screen.getByText("ollama pull qwen3:4b");
    screen.getByText(/1.35 GB/);
    const button = screen.getByRole("button", {name: /other/});
    vi.useFakeTimers();
    fireEvent.keyDown(button, {key: "Enter"});
    vi.advanceTimersByTime(1999);
    fireEvent.keyUp(button, {key: "Enter"});
    vi.advanceTimersByTime(1);
    expect(aiModel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(button, {key: " "});
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(aiModel).toHaveBeenLastCalledWith("other");
    screen.getByText("Active model: other");
  } finally {
    vi.useRealTimers();
    window.jaitra = previous;
  }
});
