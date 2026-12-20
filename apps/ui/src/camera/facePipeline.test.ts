import { afterEach, expect, it, vi } from "vitest";
import { startFaces, warmFaces } from "./facePipeline";

afterEach(() => { vi.unstubAllGlobals(); delete window.jaitra; });

it("warms once, waits for each worker reply and drops a late recognition result on close", async () => {
  const worker = {postMessage:vi.fn(), terminate:vi.fn(), onmessage:(_event: {data:unknown}) => {}};
  const construct = vi.fn();
  vi.stubGlobal("Worker", class { constructor() { construct(); return worker; } });
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({}));
  const video = {
    videoWidth:1280, videoHeight:720,
    requestVideoFrameCallback:vi.fn().mockReturnValue(2), cancelVideoFrameCallback:vi.fn(),
  };
  let resolve!: (result:unknown) => void;
  const faces = vi.fn(() => new Promise(r => {resolve = r;}));
  window.jaitra = {faces} as unknown as Window["jaitra"];
  warmFaces();
  worker.onmessage({data:{type:"ready"}});
  const stop = startFaces(video as unknown as HTMLVideoElement, false, vi.fn(), vi.fn());
  await Promise.resolve();
  expect(construct).toHaveBeenCalledOnce();
  await video.requestVideoFrameCallback.mock.calls[0][0](10);
  expect(createImageBitmap).toHaveBeenCalledWith(video,expect.objectContaining({resizeWidth:640,resizeHeight:360}));
  expect(video.requestVideoFrameCallback).toHaveBeenCalledOnce();
  worker.onmessage({data:{type:"result",faces:[{id:1,crop:"jpeg",jitter:0}],time:10,detect:5,track:1}});
  expect(faces).toHaveBeenCalledWith(["jpeg"],false);
  expect(video.requestVideoFrameCallback).toHaveBeenCalledTimes(2);
  stop();
  resolve({results:[{name:"Jaitra",provider:"CPUExecutionProvider"}]});
  await Promise.resolve();
  await Promise.resolve();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(2);
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it.each([
  ["CORE_NOT_RUNNING", "Core is not running"],
  ["FACE_MODEL_LOAD_FAILED", "face model failed to load"],
])("shows the offline reason for %s and clears it after recovery", async (code, reason) => {
  const worker = {postMessage: vi.fn(), terminate: vi.fn(), onmessage: (_event: {data: unknown}) => {}};
  vi.stubGlobal("Worker", class { constructor() { return worker; } });
  const video = {videoWidth: 640, videoHeight: 480, requestVideoFrameCallback: vi.fn(), cancelVideoFrameCallback: vi.fn()};
  const faces = vi.fn()
    .mockRejectedValueOnce(Error(`Error invoking remote method 'jaitra:faces': Error: ${code}`))
    .mockResolvedValueOnce({results: [{name: null, provider: "CUDAExecutionProvider"}]});
  window.jaitra = {faces} as unknown as Window["jaitra"];
  const display = vi.fn();
  const stop = startFaces(video as unknown as HTMLVideoElement, false, display, vi.fn());
  worker.onmessage({data: {type: "ready"}});
  await Promise.resolve();

  const frame = {type: "result", backend: "GPU", time: 10, detect: 5, track: 1};
  const face = {id: 1, name: "Unknown", crop: "jpeg", jitter: 0};
  worker.onmessage({data: {...frame, faces: [face]}});
  await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(2));
  worker.onmessage({data: {...frame, faces: [face]}});
  expect(display.mock.lastCall?.[6]).toBe(`Recognition offline (${reason})`);
  await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(3));
  worker.onmessage({data: {...frame, faces: []}});
  expect(display.mock.lastCall?.[6]).toBe("");
  stop();
});

it("shares only a single confident Jaitra expression during play and clears stale results", async () => {
  const {gameExpression} = await import("./facePipeline");
  const worker = {postMessage:vi.fn(), terminate:vi.fn(), onmessage:(_event:{data:unknown})=>{}};
  vi.stubGlobal("Worker", class { constructor() { return worker; } });
  const video = {videoWidth:640, videoHeight:480, requestVideoFrameCallback:vi.fn(), cancelVideoFrameCallback:vi.fn()};
  const stop = startFaces(video as unknown as HTMLVideoElement,false,vi.fn(),vi.fn(),true,false,true);
  worker.onmessage({data:{type:"ready"}});
  await Promise.resolve();
  const face = (label:string,confidence=.9,personId="jaitra") => ({personId,emotion:{label,confidence}});
  const frame = (...faces:unknown[]) => worker.onmessage({data:{type:"result",time:100,faces}});
  vi.useFakeTimers();
  try {
    for (const label of ["happy","sad","neutral","surprised"]) {
      frame(face(label));
      expect(gameExpression()).toBe(label);
    }
    for (const faces of [[face("sad",.5)], [face("happy",1,"other")], [face("sad"),face("happy")], [], [face("tired")]]) {
      frame(face("neutral"));
      frame(...faces);
      expect(gameExpression()).toBeUndefined();
    }
    frame(face("happy"));
    vi.advanceTimersByTime(1500);
    expect(gameExpression()).toBeUndefined();
    frame(face("happy"));
  } finally {
    stop();
    vi.useRealTimers();
  }
  expect(gameExpression()).toBeUndefined();
});
