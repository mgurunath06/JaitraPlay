import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeskGame, deskGames } from "./DeskGame";
import { places } from "./island";

vi.mock("../identity/people", () => ({peopleRequest: async () => [{name:"Asha"}]}));

afterEach(() => { cleanup(); vi.useRealTimers(); });
function play(id:string) {
  vi.useFakeTimers();
  render(<DeskGame id={id} home={vi.fn()}/>);
}
const button = (name:string) => screen.getByRole("button",{name});
const key = (key:string) => fireEvent.keyDown(window,{key});
const advance = () => act(() => {vi.advanceTimersByTime(1000);});
function place(i:number, slot=i) {
  fireEvent.click(button("Piece "+i));
  fireEvent.click(button("Space "+slot));
}

it("lists each desk game in one destination",()=>{
  for (const game of deskGames)
    expect(places.filter(p=>p.games.includes(game.activityId))).toHaveLength(1);
});

it("lights the target, supports retries and awards once after two minutes",()=>{
  play("key_hunt");
  const earned = vi.fn();
  window.addEventListener("jaitra:round-complete",earned);
  try {
    key("z");
    expect(button("J")).toHaveClass("lit");
    key("j"); advance();
    expect(earned).not.toHaveBeenCalled();
    act(()=>{vi.advanceTimersByTime(120000);});
    fireEvent.click(button("A")); key("a");
    expect(earned).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Play again/)).toBeVisible();
  } finally { window.removeEventListener("jaitra:round-complete",earned); }
});

it("guides spelling through Jaitra, saved names and words",async()=>{
  await act(async()=>play("type_name"));
  for (const word of ["JAITRA","ASHA"]) {
    for (const letter of word) {
      expect(button(letter)).toHaveClass("lit");
      key(letter);
    }
    advance();
  }
  expect(button("C")).toHaveClass("lit");
});

it.each([["shape_sorter",3],["jigsaw",4],["day_order",5]] as const)("matches %s without losing progress", (id,n)=>{
  play(id);
  place(2,1);
  expect(button("Space 1")).toHaveClass("hole");
  if (id==="day_order") {
    place(2);
    expect(button("Space 2")).toHaveClass("hole");
  }
  for(let i=1;i<=n;i++) place(i);
  expect(screen.getByText("⭐ 1")).toBeVisible();
});

it("accepts the next pattern item",()=>{
  play("next_item");
  place(2,1);
  expect(screen.getByText("⭐ 1")).toBeVisible();
});

it("drops a captured piece on the space under the pointer",()=>{
  play("shape_sorter");
  const piece = button("Piece 1"), hole = button("Space 1");
  piece.setPointerCapture = vi.fn();
  const previous = document.elementFromPoint;
  try {
    document.elementFromPoint = () => hole.firstElementChild;
    fireEvent.pointerDown(piece);
    fireEvent.pointerUp(piece);
    expect(hole).toHaveClass("placed");
  } finally { document.elementFromPoint = previous; }
});

it("rotates the short hand by dragging across the dial",()=>{
  play("set_clock");
  const hand = button("short hand"), dial = hand.parentElement!;
  dial.setPointerCapture = vi.fn();
  dial.hasPointerCapture = () => true;
  dial.getBoundingClientRect = () => new DOMRect(0,0,400,400);
  fireEvent.pointerDown(hand);
  fireEvent.pointerMove(dial,{clientX:390,clientY:200});
  fireEvent.pointerUp(dial,{clientX:390,clientY:200});
  expect(screen.getByText("⭐ 1")).toBeVisible();
});

it("sets whole and half hours",()=>{
  play("set_clock");
  fireEvent.click(button("3")); advance();
  fireEvent.click(button("8"));
  expect(button("long hand")).toHaveAttribute("aria-pressed","true");
  fireEvent.click(button("6"));
  expect(screen.getByText("⭐ 2")).toBeVisible();
});

it("keeps the car on the road and reaches home",()=>{
  play("mouse_maze");
  key("ArrowDown");
  expect(button("Road 0")).toHaveTextContent("🚗");
  for (const direction of ["Right","Right","Down","Down","Left","Left","Down","Down",...Array(6).fill("Right")])
    key("Arrow"+direction);
  expect(screen.getByText("⭐ 1")).toBeVisible();
});
