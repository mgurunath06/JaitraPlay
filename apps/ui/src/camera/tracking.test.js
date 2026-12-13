import { expect, it } from "vitest";
import { bridge, Identity, OneEuro, Tracker } from "./tracking.mjs";

it("preserves IoU IDs across reordering and brief misses, then expires lost tracks", () => {
  const t = new Tracker();
  const a = [10,10,80,80,30,40], b = [200,20,80,80,220,40];
  t.update([a,b],0);
  t.update([],400);
  const tracks = t.update([b,[12,10,80,80,32,40]],800);
  expect(tracks.map(t=>t.id)).toEqual([2,1]);
  expect(tracks[1].box[4]).toBeLessThan(32);
  expect(t.update([a],2300)[0].id).toBe(3);
});

it("attenuates still noise but follows fast motion", () => {
  const filter = new OneEuro();
  filter.update(0,0);
  expect(filter.update(2,33)).toBeLessThan(1);
  expect(filter.update(100,66)).toBeGreaterThan(60);
});

it("requires two agreements in one second, tolerates a miss and drops prolonged disagreement", () => {
  const id = new Identity();
  id.vote("Jaitra",0);
  id.vote("Jaitra",1100);
  expect(id.name).toBeNull();
  id.vote(null,1400);
  id.vote("Jaitra",1700);
  id.vote("Another",2100);
  id.vote(null,2400);
  id.expire(3199);
  expect(id.name).toBe("Jaitra");
  id.expire(3200);
  expect(id.name).toBeNull();
});

// Run the actual worker with synthetic landmarks and an unanswered recognition request.
it.each([[640,480,80,20],[1920,1080,64,1830]])("captures small off-centre faces at %i x %i while votes are pending",async(width,height,size,left)=>{
  const {readFileSync} = await import("node:fs");
  const {runInNewContext} = await import("node:vm");
  const {resolve} = await import("node:path");
  const root = process.cwd();
  const worker = readFileSync(resolve(root,root.endsWith("ui") ? "public" : "apps/ui/public","camera/face-worker.js"),"utf8");
  const results = [];
  const context = {
    importScripts(){}, performance, self:{crypto:{randomUUID:()=>"stream"},postMessage:data=>results.push(data)},
    OffscreenCanvas:class {getContext(){return {};}},
    trackerInstance:new Tracker(),
    detections:[160,size].map((size,i)=>({
      boundingBox:{originX:i?left:250,originY:100,width:size,height:size},
      keypoints:[{x:i?(left+16)/width:280/width,y:125/height},{x:i?(left+46)/width:350/width,y:125/height}],
    })),
  };
  const processFrame = runInNewContext(worker+`
    tracker=trackerInstance;
    bridge=()=>null;
    shirt=()=>null;
    detector={detectForVideo:()=>({detections})};
    aligned=async()=>"jpeg";
    processFrame;
  `,context);
  for(let t=0;t<=2400;t+=200){
    context.detections[1].boundingBox.originX+=.5;
    await processFrame({width,height},t,true);
  }
  const small = results.map(r=>r.faces[1]);
  expect(small.at(-1)).toMatchObject({steady:true,hint:""});
  expect(small.filter(f=>f.crop)).toHaveLength(1);
  expect(small.filter(f=>f.capture)).toHaveLength(6);
});

it("breaks learning on crossing, raw jumps or one missed detection, allowing separated faces", () => {
  const t = new Tracker();
  const box=x=>[x,0,80,80];
  const first=t.update([box(0)],0)[0].chain;
  expect(t.update([box(0),box(140)],100)[0].chain).toBe(first);
  expect(t.update([box(30),box(95)],200).every(v=>!v.chain)).toBe(true);
  t.update([box(0),box(140)],300);
  const next=t.update([box(0),box(140)],800)[0].chain;
  expect(next).not.toBe(first);
  t.update([],850);
  const after=t.update([box(0)],900)[0].chain;
  expect(after).not.toBe(next);
  expect(t.update([box(35)],950)[0].chain).not.toBe(after);
});

it("uses clothing for display only on a continuing track and forgets it on exit", () => {
  const t=new Tracker();
  const track=t.update([[0,0,90,90]],0)[0];
  track.identity.vote("Jaitra",10);
  track.identity.vote("Jaitra",50);
  const rgb=[80,50,100];
  bridge(track,rgb,60);
  t.update([],100);
  expect(t.update([[0,0,90,90]],2000)[0]).toBe(track);
  expect(bridge(track,rgb,2000)).toBe("Jaitra");
  expect(track.identity.name).toBeNull();
  expect(bridge(track,rgb,4000)).toBeNull();
  expect(bridge(new Tracker().update([[0,0,90,90]],0)[0],rgb,100)).toBeNull();
});

it("requires agreement between detector, aligned landmarks and clear hands for learning",async()=>{
  const {readFileSync}=await import("node:fs");
  const {runInNewContext}=await import("node:vm");
  const {resolve}=await import("node:path");
  const root=process.cwd();
  const worker=readFileSync(resolve(root,root.endsWith("ui")?"public":"apps/ui/public","camera/face-worker.js"),"utf8");
  const points=Array.from({length:468},()=>({x:.5,y:.6}));
  const sample={
    faceLandmarks:[points],
    facialTransformationMatrixes:[{data:[1,0,0,0,0,1,0,0,0,0,1,0]}],
    faceBlendshapes:[{categories:[{categoryName:"mouthSmileLeft",score:.95}]}],
  };
  const observe=runInNewContext(worker+"\ndriving.album={instance:{detect:()=>sample}}; observation;",{
    sample,importScripts(){},self:{crypto:{randomUUID:()=>"stream"}},
    OffscreenCanvas:class {getContext(){return {};}},
  });
  const t={chain:2,raw:[0,0,100,100,30,30,70,30,50,50]};
  expect(await observe(t,0,.95,false,false)).toMatchObject({clear:true,expression:"smile",track:"stream-2"});
  expect((await observe(t,1,.95,true,false)).clear).toBe(false);
  expect((await observe(t,2,.5,false,false)).clear).toBe(false);
  points[1].x=.9;
  expect((await observe(t,3,.95,false,false)).clear).toBe(false);
});
