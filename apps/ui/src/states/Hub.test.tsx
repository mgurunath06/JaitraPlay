import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Hub } from "./Hub";
import { speakMimo } from "../components/mimo";

vi.mock("../components/mimo", () => ({ quietMimo: vi.fn(), reactMimo: vi.fn(), speakMimo: vi.fn(), clearMimoAnswer: vi.fn(), showMimoAnswer: vi.fn() }));

it.each([/Jaitra Express/, /Road Trip/])("pauses questions before starting %s", async name => {
  const previous = window.jaitra;
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  const gameFocus = vi.fn((active: boolean) => active ? paused : Promise.resolve());
  window.jaitra = { gameFocus, stickers: async () => [] } as unknown as Window["jaitra"];
  const view = render(<Hub activities={[]} onPlayingChange={vi.fn()} homeRequest={0} />);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Road & Rail Town" }));
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(gameFocus).toHaveBeenLastCalledWith(true));
    expect(screen.getByText("Getting ready...")).toBeVisible();
    view.unmount();
    release();
    await waitFor(() => expect(gameFocus).toHaveBeenLastCalledWith(false));
  } finally {
    release();
    window.jaitra = previous;
  }
});

const activities = [
  { activityId: "picture_guess", title: "Look & Guess", description: "Pictures", icon: "🐘", availability: "AVAILABLE" as const },
  { activityId: "memory_cards", title: "Find the Pairs", description: "Pairs", icon: "🃏", availability: "AVAILABLE" as const },
  { activityId: "riddle_guess", title: "Guess It!", description: "Riddles", icon: "❓", availability: "AVAILABLE" as const },
  { activityId: "storybook", title: "Storybook", description: "Stories", icon: "📖", availability: "AVAILABLE" as const },
  { activityId: "tell_time", title: "What's the Time?", description: "Clock", icon: "🕒", availability: "AVAILABLE" as const },
  { activityId: "air_writing", title: "Air Writing", description: "Letters", icon: "?", availability: "AVAILABLE" as const },
];

afterEach(() => { vi.useRealTimers(); window.localStorage.clear(); vi.clearAllMocks(); });

it("groups existing games with child titles and keeps future games off the shelf", () => {
  render(<Hub activities={activities} onPlayingChange={vi.fn()} homeRequest={0} />);
  for (const name of ["Word Woods", "Number Garden", "Puzzle Tower", "Story Nook", "Move & Play Arena", "Make Studio", "Road & Rail Town"]) {
    expect(screen.getByRole("button", { name })).toBeVisible();
  }
  fireEvent.click(screen.getByRole("button", { name: "Puzzle Tower" }));
  vi.clearAllMocks();
  for (const title of ["Look & Guess", "Find the Pairs", "Guess It!"]) {
    expect(screen.getByRole("button", { name: title + ", available" })).toBeVisible();
  }
  expect(screen.queryByRole("button", { name: /Count It!/ })).not.toBeInTheDocument();
  expect(within(screen.getByRole("button", { name: "Find the Pairs, available" })).getByText("🃏")).toBeVisible();
  const guess = screen.getByRole("button", { name: "Look & Guess, available" });
  fireEvent.focus(guess);
  fireEvent.click(guess);
  expect(speakMimo).toHaveBeenCalledOnce();
  expect(speakMimo).toHaveBeenCalledWith("Look & Guess");
});

it("honours saved game and section visibility and lets a grown-up change it", () => {
  vi.useFakeTimers();
  window.localStorage.setItem("jaitra-hidden-games", JSON.stringify(["memory_cards"]));
  window.localStorage.setItem("jaitra-hidden-sections", JSON.stringify(["stories"]));
  render(<Hub activities={activities} onPlayingChange={vi.fn()} homeRequest={0} />);
  expect(screen.queryByRole("button", { name: "Find the Pairs, available" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Story Nook/ })).not.toBeInTheDocument();
  const gear = screen.getByRole("button", { name: /Hold for two seconds/ });
  fireEvent.pointerDown(gear, { button: 0 });
  act(() => vi.advanceTimersByTime(2000));
  fireEvent.click(screen.getByRole("checkbox", { name: "Show Find the Pairs" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Show Story Nook section" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByRole("button", { name: "Story Nook" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Puzzle Tower" }));
  expect(screen.getByRole("button", { name: "Find the Pairs, available" })).toBeVisible();
});

it("shows all six new local games in their shelf sections and opens a quiz", async () => {
  const newGames = [
    ["counting_numbers", "Count It!", "🔢"],
    ["shapes_sorting", "Shapes", "🔶"],
    ["rhyme_time", "Sing & Rhyme", "🎵"],
    ["good_manners", "Kind Words", "🤝"],
    ["animal_sounds", "Animal Sounds", "🐮"],
    ["daily_routine", "My Day", "🌞"],
  ].map(([activityId, title, icon]) => ({ activityId, title, icon, description: "Tap to play", availability: "AVAILABLE" as const }));
  render(<Hub activities={newGames} onPlayingChange={vi.fn()} homeRequest={0} />);
  fireEvent.click(screen.getByRole("button", { name: "Story Nook" }));
  for (const game of newGames.slice(2, 5)) expect(screen.getByRole("button", { name: game.title + ", available" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Exit to home/ }));
  fireEvent.click(screen.getByRole("button", { name: "Number Garden" }));
  for (const game of [newGames[0], newGames[1], newGames[5]]) expect(screen.getByRole("button", { name: game.title + ", available" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Count It!, available" }));
  expect(await screen.findByText("Count It!")).toBeVisible();
});

it("recovers the book after startup and a second outage without posting stickers", async () => {
  vi.useFakeTimers();
  const previous = window.jaitra;
  const stickers = vi.fn().mockRejectedValueOnce(Error("starting")).mockRejectedValueOnce(Error("restarting"))
    .mockResolvedValue([{ activity: "picture_guess", amount: 2 }]);
  window.jaitra = { stickers, gameFocus: async () => {} } as unknown as Window["jaitra"];
  const view = render(<Hub activities={activities} onPlayingChange={vi.fn()} homeRequest={0} />);
  try {
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    fireEvent.click(screen.getByRole("button", { name: /Sticker book/ }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting");
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByTitle("Look & Guess")).toHaveLength(2);
    expect(screen.getByRole("img", { name: "1 sticker to next prize" })).toBeVisible();
    expect(stickers.mock.calls).toEqual([[undefined], [undefined], [undefined]]);
  } finally {
    view.unmount();
    window.jaitra = previous;
  }
});
