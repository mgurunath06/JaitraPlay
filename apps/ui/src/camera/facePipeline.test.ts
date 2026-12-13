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
