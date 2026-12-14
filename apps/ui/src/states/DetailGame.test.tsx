import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DetailGame } from "./DetailGame";
import { coreClient } from "../app/coreClient";
import { speakMimo } from "../components/mimo";

vi.mock("../components/mimo", () => ({ speakMimo: vi.fn(), quietMimo: vi.fn() }));
vi.mock("./GameCamera", () => ({ GameCamera: () => null }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("accepts either side, ignores repeats and celebrates after six pictures", () => {
  vi.useFakeTimers();
  const finish = vi.fn();
  window.addEventListener("jaitra:round-complete", finish, { once:true });
  const { container } = render(<DetailGame id="spot_difference" home={vi.fn()} />);
  for (let scene = 0; scene < 6; scene++) {
    const buttons = container.querySelectorAll(".detail-scene button");
    expect(buttons).toHaveLength(12);
    for (let i = 0; i < 6; i++) {
      fireEvent.click(buttons[i]);
      fireEvent.click(buttons[i+6]);
    }
    expect(container.querySelectorAll(".found")).toHaveLength(8);
    act(() => vi.advanceTimersByTime(2300));
  }
  expect(finish).toHaveBeenCalledTimes(1);
});

it("helps after a matching item and explains the odd one", () => {
  render(<DetailGame id="odd_one" home={vi.fn()} />);
  fireEvent.click(screen.getByText("🍎"));
  expect(screen.getByText("🥕")).toHaveClass("spark");
  fireEvent.click(screen.getByText("🥕"));
  expect(speakMimo).toHaveBeenCalledWith(expect.stringContaining("vegetable"));
});

it("reads six offline pages with the chosen cast and reuses shelf art", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Error("offline")));
  vi.spyOn(coreClient,"listStorybooks").mockResolvedValue([
    {storyId:"book", title:"Garden", topic:"garden", completedPages:15, createdAt:"today"},
  ]);
  vi.spyOn(coreClient,"getStorybookImage").mockResolvedValue("picture.png");
  render(<DetailGame id="build_story" home={vi.fn()} />);
  for (const name of ["Jaitra","garden","duck"]) fireEvent.click(screen.getByRole("button",{name}));
  await screen.findByText(/Jaitra went to the garden.*duck/);
  for (let i=1; i<=6; i++) {
    await waitFor(() => expect(coreClient.getStorybookImage).toHaveBeenCalledWith("book",i));
    fireEvent.click(screen.getByRole("button",{name:"Next"}));
  }
  expect(screen.getByRole("button",{name:"Again"})).toBeVisible();
});
