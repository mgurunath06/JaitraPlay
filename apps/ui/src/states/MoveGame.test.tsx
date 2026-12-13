import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MoveGame } from "./MoveGame";
import { edge, focusPair, movement, quizGesture, shapeScore } from "./motion";

vi.mock("./GameCamera",()=>({GameCamera:()=>null}));
afterEach(()=>{vi.useRealTimers();});

function pose(x=.5,y=.6) {
  const p=Array.from({length:29},()=>({x,y}));
  p[11]={x:x-.06,y:y-.2}; p[12]={x:x+.06,y:y-.2};
  p[13]={x:x-.1,y:y-.24}; p[14]={x:x+.1,y:y-.24};
  return p;
}

it("accepts approximate shapes and rejects partial arms",()=>{
  const p=pose();
  p[15]={x:.45,y:.22}; p[16]={x:.56,y:.23};
  expect(shapeScore(p,true)).toBeGreaterThanOrEqual(.8);
  expect(shapeScore(p,false)).toBeLessThan(.8);
  p[15]={x:.26,y:.32}; p[16]={x:.71,y:.3};
  expect(shapeScore(p,false)).toBeGreaterThanOrEqual(.8);
  expect(shapeScore(p,true)).toBeLessThan(.8);
  expect(shapeScore(p.slice(0,16),false)).toBe(0);
});

it("requires lift, mirrors direction and ignores tracking gaps",()=>{
  const track=movement();
  expect(track(pose(),0)?.moving).toBe(false);
  expect(track(pose(.56),150)?.hop).toBe(0);
  expect(track(pose(.6,.55),300)).toEqual({moving:true,hop:1});
  expect(track(pose(.6,.55),460)?.hop).toBe(0);
  expect(track([],600)).toBeUndefined();
  expect(track(pose(),1300)?.hop).toBe(0);
  expect(track(pose(.42,.55),1450)?.hop).toBe(2);
});

it("uses a brief gesture once and rearms after release",()=>{
  const read=edge();
  expect(quizGesture({aspect:1,scores:{},signs:[{categoryName:"Thumb_Down",score:.9}]},3)).toBe(2);
  expect(quizGesture({aspect:1,scores:{},signs:[{categoryName:"Thumb_Up",score:.9}]},2,true)).toBe(2);
  const hand=Array.from({length:21},(_,i)=>({x:0,y:i>=5 && i<=16 ? i : 0,z:0}));
  expect(quizGesture({aspect:1,scores:{},world:[hand]},3)).toBe(3);
  expect([read(2,0),read(2,80),read(2,160),read(0,200),read(0,350),read(1,400),read(1,480)])
    .toEqual([0,2,0,0,0,0,1]);
});

it("pops focus letters and word lengths and awards one sticker",()=>{
  vi.useFakeTimers();
  expect(focusPair("go, bus",1)).toEqual(["B","3"]);
  const sticker=vi.fn();
  window.addEventListener("jaitra:round-complete",sticker);
  render(<MoveGame id="balloon_pop" home={vi.fn()}/>);
  fireEvent.keyDown(window,{key:"1"});
  expect(screen.getByLabelText("Balloon 1")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Balloon 2"));
  expect(screen.getByLabelText("Balloon 2")).toBeDisabled();
  act(()=>vi.advanceTimersByTime(145000));
  expect(sticker).toHaveBeenCalledTimes(1);
  window.removeEventListener("jaitra:round-complete",sticker);
});

it("lets a child retry a hop and play without tracking",()=>{
  render(<MoveGame id="number_hop" home={vi.fn()}/>);
  fireEvent.keyDown(window,{key:"ArrowRight"});
  expect(screen.queryByText("✨⭐✨")).toBeNull();
  fireEvent.keyDown(window,{key:"ArrowLeft"});
  expect(screen.getByText("✨⭐✨")).toBeVisible();
});

it.each(["freeze_dance","make_shape"])("supports taps in %s",id=>{
  vi.useFakeTimers();
  const {container}=render(<MoveGame id={id} home={vi.fn()}/>);
  act(()=>vi.advanceTimersByTime(8000));
  if (id==="freeze_dance") expect(screen.getByText(/Freeze like/)).toBeVisible();
  fireEvent.click(container.querySelector(".move-stage button")!);
  expect(screen.getByText("✨⭐✨")).toBeVisible();
});
