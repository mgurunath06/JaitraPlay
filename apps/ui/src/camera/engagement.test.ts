import { expect, it, vi } from "vitest";
import { beginEngagement, endEngagement, Engagement, faceCue, motionCue } from "./engagement";
import { initialInput, Run } from "../locopilot/run";
import { routes } from "../locopilot/data";

it("requires sustained tracking, restores on tap and fails open after dropouts", () => {
  const s = new Engagement();
  expect(s.read(20000).soft).toBe(false);
  for (let t = 0; t <= 18000; t += 500) s.sample(t, false);
  expect(s.read(18000).soft).toBe(true);
  s.tap(18001);
  expect(s.read(18001).soft).toBe(false);
  for (let t = 18500; t <= 36500; t += 500) s.sample(t, false);
  expect(s.read(36500).soft).toBe(true);
  expect(s.read(38000).soft).toBe(false);
  s.sample(38100, false);
  expect(s.read(38100).soft).toBe(false);
});

it("filters single cues and spaces reactions and stickers", () => {
  const s = new Engagement();
  for (let i = 0; i < 4; i++) {
    const t = i * 21000;
    s.sample(t, true);
    expect(s.read(t).react).toBe(false);
    s.sample(t + 250, true);
    expect(s.read(t + 250)).toEqual({soft:false, react:true, bonus:i === 3});
    expect(s.read(t + 500).react).toBe(false);
  }
});

it("accepts smiles, waves and moving wrists in fresh games", () => {
  const clock = vi.spyOn(performance, "now");
  try {
    for (const cue of ["smile", "wave", "move"]) {
      const s = beginEngagement();
      for (let i = 0; i < 3; i++) {
        clock.mockReturnValue(i * 250);
        if (cue === "smile") faceCue(true);
        else motionCue(undefined, [{x:.1 * i,y:.5}], cue === "wave");
      }
      expect(s.read(500).react).toBe(true);
      endEngagement();
    }
  } finally { clock.mockRestore(); }
});

it("coasts at speed and preserves low-speed power", () => {
  const run = new Run({route:routes.desert,engine:"WDP4D",coaches:["chair"]});
  run.change({...initialInput,flag:true,auto:false,notch:6,coast:true});
  for (const car of run.train.cars) car.v = 12;
  run.step();
  expect(run.train.notch).toBe(0);
  expect(run.train.cars[0].v).toBeGreaterThan(11);
  for (const car of run.train.cars) car.v = 4;
  run.step();
  expect(run.train.notch).toBe(6);
});

it("releases coasting immediately on input and clears the game listener", async () => {
  const { render, fireEvent } = await import("@testing-library/react");
  const { createElement } = await import("react");
  const { ActivePlay } = await import("./ActivePlay");
  const { readSettings } = await import("../setup/settings");
  const transitions: boolean[] = [];
  const coast = (e: Event) => transitions.push((e as CustomEvent<boolean>).detail);
  window.addEventListener("jaitra:coast", coast);
  vi.useFakeTimers();
  const view = render(createElement(ActivePlay, { settings: readSettings() }));
  try {
    for (let i = 0; i < 40; i++) {
      faceCue(false);
      vi.advanceTimersByTime(500);
    }
    expect(transitions).toEqual([true]);
    fireEvent.pointerDown(window);
    expect(transitions).toEqual([true, false]);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    view.unmount();
    window.removeEventListener("jaitra:coast", coast);
    vi.useRealTimers();
  }
});
