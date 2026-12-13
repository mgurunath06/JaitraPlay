import { expect, it, vi } from "vitest";
import { candidates, fingerCount, GestureGate, owner, type Candidate } from "./gestures";
import type { FaceBox } from "./facePipeline";

function fixture(count: number) {
  const points = Array.from({length:21}, () => ({x:0,y:0,z:0}));
  for (let i=0;i<4;i++) {
    const x = 1.5-i;
    const joints = i<count ? [2,3,4,5] : [2,3,2.5,2];
    joints.forEach((y,j) => { points[5+4*i+j] = {x,y,z:0}; });
  }
  points[3] = {x:2,y:1,z:0};
  points[4] = {x:count===5 ? 4 : 1,y:1,z:0};
  return points;
}

it.each([0,1,2,3,4,5])("counts %i fingers including rotated hands", count => {
  const points = fixture(count);
  expect(fingerCount(points)).toBe(count);
  expect(fingerCount(points.map(({x,y}) => ({x:y,y:0,z:-x})))).toBe(count);
});

it("only assigns a nearby single recognised track", () => {
  const face = {id:1,x:100,y:100,w:100,h:100,name:"Jaitra"} as FaceBox;
  expect(owner([face],260,150)).toBe(face);
  expect(owner([face],550,150)).toBeNull();
  expect(owner([face,face],150,150)).toBeNull();
  expect(owner([{...face,name:"Unknown"}],150,150)).toBeNull();
});

const sign: Candidate = {name:"victory", hand:"right", person:"Jaitra", track:3, confidence:.9};

it("dispatches the typed contract once after a continuous hold", () => {
  const listener = vi.fn((event: WindowEventMap["jaitra:gesture"]) => event.detail);
  window.addEventListener("jaitra:gesture",listener);
  const gate = new GestureGate();
  for (const t of [0,100,249]) expect(gate.update([sign],t)).toBe("");
  expect(listener).not.toHaveBeenCalled();
  for (const t of [250,350,500]) expect(gate.update([sign],t)).toBe("right victory");
  window.removeEventListener("jaitra:gesture",listener);
  expect(listener).toHaveBeenCalledOnce();
  expect(listener.mock.results[0].value).toEqual({name:"victory",hand:"right",person:"Jaitra",
    confidence:.9,timestamp:expect.any(Number)});
});

it("resets on gaps and track changes and cools down independently by hand and sign", () => {
  const listener = vi.fn();
  window.addEventListener("jaitra:gesture",listener);
  const gate = new GestureGate(50,400);
  gate.update([sign],0);
  gate.update([sign],300);
  gate.update([{...sign,track:4}],350);
  gate.update([sign],400);
  expect(listener).not.toHaveBeenCalled();
  gate.update([sign],450);
  gate.update([],460);
  const items: Candidate[] = [sign,{...sign,hand:"left"},{...sign,name:"fingers 2"}];
  for (const t of [470,520,650,800]) gate.update(items,t);
  expect(listener).toHaveBeenCalledTimes(3);
  gate.update(items,850);
  window.removeEventListener("jaitra:gesture",listener);
  expect(listener).toHaveBeenCalledTimes(4);
});

it.each([
  ["Thumb_Up","thumbs up"], ["Thumb_Down","thumbs down"], ["Closed_Fist","closed fist"],
  ["Open_Palm","open palm"], ["Pointing_Up","pointing up"], ["Victory","victory"], ["ILoveYou","I love you"],
])("maps %s from unmirrored camera input", (categoryName,name) => {
  const result = {
    landmarks:[[ {x:.5,y:.5,z:0,visibility:1} ]],
    worldLandmarks:[fixture(2).map(point => ({...point,visibility:1}))],
    gestures:[[{categoryName,score:.8,index:0,displayName:""}]],
    handedness:[[{categoryName:"Left",score:.9,index:0,displayName:""}]],
    handednesses:[],
  };
  expect(candidates(result,[],640,480)).toMatchObject([
    {name,hand:"right",person:null,confidence:.8}, {name:"fingers 2",hand:"right"},
  ]);
});
