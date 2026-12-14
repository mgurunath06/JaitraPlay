import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const idleSnapshot = {
  apiVersion: "1.0" as const,
  type: "STATE_SNAPSHOT" as const,
  payload: {
    appState: "IDLE" as const,
    childDisplayName: "JAITRA",
    companionName: "Mimo",
    capabilities: { voice: "DISABLED" as const, camera: "DISABLED" as const },
    activities: [
      {
        activityId: "picture_guess",
        title: "Look & Guess",
        description: "Spot the animal that Mimo asks for.",
        icon: "🐘",
        availability: "AVAILABLE" as const,
      },
      {
        activityId: "memory_cards",
        title: "Find the Pairs",
        description: "Turn over cards and find every pair.",
        icon: "🃏",
        availability: "AVAILABLE" as const,
      },
    ],
  },
};

describe("child shell", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.jaitra = {
      identity: vi.fn().mockResolvedValue(null),
      stickers: vi.fn().mockResolvedValue([]),
      noteActivity: vi.fn().mockResolvedValue(undefined),
      transcribe: vi.fn().mockResolvedValue({ text: "elephant" }),
      quit: vi.fn().mockResolvedValue(undefined),
      getSnapshot: vi.fn().mockResolvedValue(idleSnapshot),
      sendCommand: vi.fn().mockResolvedValue({ status: "OK" }),
      createStorybook: vi.fn(),
      listStorybooks: vi.fn().mockResolvedValue([]),
      getStorybook: vi.fn(),
      getStorybookImage: vi.fn(),
      getQuestion: vi.fn().mockResolvedValue({
        activityId: "picture_guess",
        prompt: "Can you find the elephant?",
        hint: "Look for a long trunk.",
        choices: [
          { value: "lion", label: "🦁", color: null },
          { value: "elephant", label: "🐘", color: null },
          { value: "frog", label: "🐸", color: null },
          { value: "duck", label: "🦆", color: null },
        ],
        answer: "elephant",
        explanation: "Elephants have long trunks.",
        provider: "mwapi",
      }),
    };
  });

  afterEach(() => {
    delete window.jaitra;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("renders the authoritative idle snapshot", async () => {
    render(<App />);
    expect(screen.getByRole("img", { name: "Jaitra Labs" })).toBeVisible();
    expect(screen.getByText("Mimo is waking up…")).toBeVisible();
    await act(async () => Promise.resolve());
    expect(screen.getByRole("heading", { name: "Ready to play?" })).toBeVisible();
    expect(screen.getByLabelText("Mimo, your play companion")).toBeVisible();
  });

  it("reports real interaction at most once per minute", async () => {
    render(<App />);
    await act(async () => Promise.resolve());
    fireEvent.pointerDown(window);
    await act(async () => Promise.resolve());
    expect(window.jaitra?.noteActivity).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(window.jaitra?.noteActivity).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    fireEvent.pointerDown(window);
    expect(window.jaitra?.noteActivity).toHaveBeenCalledTimes(2);
  });

  it("emits a semantic command without choosing a destination", async () => {
    render(<App />);
    await act(async () => Promise.resolve());
    fireEvent.click(screen.getByRole("button", { name: "Let’s play" }));
    await act(async () => Promise.resolve());
    expect(window.jaitra?.sendCommand).toHaveBeenCalledWith("BEGIN_INTERACTION");
  });

  it("shows branded recovery when core is unavailable", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockRejectedValue(new Error("offline"));
    render(<App />);
    await act(async () => Promise.resolve());
    expect(screen.getByRole("status")).toHaveTextContent("tiny moment");
    window.jaitra!.getSnapshot = vi.fn().mockResolvedValue(idleSnapshot);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await act(async () => Promise.resolve());
    expect(screen.getByRole("heading", { name: "Ready to play?" })).toBeVisible();
  });

  it("uses the Vite proxy when viewed in a development browser", async () => {
    delete window.jaitra;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => idleSnapshot }),
    );
    render(<App />);
    await act(async () => Promise.resolve());
    expect(screen.getByRole("heading", { name: "Ready to play?" })).toBeVisible();
    expect(fetch).toHaveBeenCalledWith("/api/v1/snapshot?connect=true", expect.objectContaining({ cache: "no-store" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(fetch).toHaveBeenLastCalledWith("/api/v1/snapshot", expect.objectContaining({ cache: "no-store" }));
  });

  it("shows multiple playable apps and completes a game round", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockResolvedValue({
      ...idleSnapshot,
      payload: { ...idleSnapshot.payload, appState: "HUB" as const },
    });
    render(<App />);
    await act(async () => Promise.resolve());

    expect(screen.getByRole("heading", { name: "Mimo’s Island" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Puzzle Tower" }));
    expect(screen.getByRole("button", { name: "Look & Guess, available" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Find the Pairs, available" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Look & Guess, available" }));
    await act(async () => { await vi.dynamicImportSettled(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("heading", { name: "Can you find the elephant?" })).toBeVisible();
    expect(screen.getByLabelText("Question API: MWAPI")).toHaveTextContent("API · MWAPI");
    expect(screen.queryByRole("button", { name: "Setup" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Exit app" })).toBeNull();
    expect(screen.getByRole("button", { name: "Exit to home" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Option 2: 🐘" }));
    expect(window.jaitra!.stickers).toHaveBeenCalledWith("picture_guess");
    expect(screen.getByRole("status")).toHaveTextContent("Brilliant");
    expect(screen.getByLabelText("1 stars")).toBeVisible();
    expect(screen.getByText("Hooray! Great thinking!")).toBeVisible();
    // A restarted Core sends a fresh IDLE snapshot while the player is mid-game.
    vi.mocked(window.jaitra!.getSnapshot).mockResolvedValue(idleSnapshot);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByLabelText("1 stars")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Exit to home" }));
    expect(screen.getByRole("button", { name: "Setup" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Mimo’s Island" })).toBeVisible();
  });
  it("can exit even when the core is unavailable", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockRejectedValue(new Error("offline"));
    render(<App />);
    await act(async () => Promise.resolve());
    fireEvent.click(screen.getByRole("button", { name: "Exit app" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(window.jaitra!.quit).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Exit now" }));
    expect(window.jaitra!.quit).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByText("Exit now"), { key: "Enter" });
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(window.jaitra!.quit).toHaveBeenCalledOnce();
  });

  it("offers self-reported room hunts and a skip without claiming verification", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockResolvedValue({
      ...idleSnapshot, payload: { ...idleSnapshot.payload, appState: "HUB" },
    });
    window.jaitra!.getQuestion = vi.fn().mockResolvedValue({
      activityId: "picture_guess", kind: "room_hunt", provider: "local",
      prompt: "Can you point to something blue nearby?", hint: "Stay in this room.",
      choices: [], answer: "", explanation: "Thanks for exploring blue!",
    });
    render(<App />);
    await act(async () => Promise.resolve());
    fireEvent.click(screen.getByRole("button", { name: "Puzzle Tower" }));
    fireEvent.click(screen.getByRole("button", { name: "Look & Guess, available" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(document.documentElement.dataset.mode).toBe("room");
    fireEvent.click(screen.getByText(/ready$/i));
    expect(screen.getByRole("button", { name: "Skip this hunt" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "I found one!" }));
    expect(screen.getByRole("status")).toHaveTextContent("Thanks for exploring blue!");
    expect(screen.getByLabelText("0 stars")).toBeVisible();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.documentElement.dataset.mode).toBe("desk");
  });

  it("requests only one initial round under StrictMode", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockResolvedValue({
      ...idleSnapshot, payload: { ...idleSnapshot.payload, appState: "HUB" },
    });
    render(<StrictMode><App /></StrictMode>);
    await act(async () => Promise.resolve());
    fireEvent.click(screen.getByRole("button", { name: "Puzzle Tower" }));
    fireEvent.click(screen.getByRole("button", { name: "Look & Guess, available" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(window.jaitra!.getQuestion).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("heading", { name: "Mimo’s Island" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("opens setup from recovery and closes it with Escape", async () => {
    window.jaitra!.getSnapshot = vi.fn().mockRejectedValue(new Error("offline"));
    render(<App />);
    await act(async () => Promise.resolve());
    window.jaitra!.fullscreen = vi.fn(async (value?: boolean) => value ?? true);
    fireEvent.click(screen.getByRole("button", { name: "Setup" }));
    fireEvent.keyDown(screen.getByText("Open setup"), { key: "Enter" });
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    fireEvent.click(screen.getByText("Switch to windowed"));
    await act(async () => Promise.resolve());
    expect(screen.getByText("Switch to fullscreen")).toBeVisible();
    const mode = screen.getByLabelText(/Default to room mode/);
    fireEvent.click(mode);
    expect(document.documentElement.dataset.mode).toBe("room");
    fireEvent.click(mode);
    expect(document.documentElement.dataset.mode).toBe("desk");
    await act(async () => Promise.resolve());
    expect(screen.getByRole("dialog", { name: "Voice & camera setup" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Test camera" })).toBeVisible();
    expect(screen.getByText(/Could not check voice recognition/)).toBeVisible();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

});
