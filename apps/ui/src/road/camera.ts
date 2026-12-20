import { motionCue, reserveCamera } from "../camera/engagement";
import { learnDuringPlay, startFaces, type FaceBox } from "../camera/facePipeline";
import type { Sample } from "./drive";

export function camera(
  id: string,
  room: boolean,
  onSample: (s: Sample, t: number) => void,
  indicator: (on: boolean) => void,
  onFrame?: (presented: number, time: number) => void,
  model?: "hands" | "face" | "pose",
  onFaces?: (faces:FaceBox[])=>void,
  activeOnly = false,
) {
  const release = activeOnly ? undefined : reserveCamera();
  const video = document.createElement("video");
  let stream: MediaStream | undefined,
    worker: Worker | undefined,
    closed = false;
  let stopLearning: (()=>void) | undefined;
  function stop() {
    if (!closed) release?.();
    stopLearning?.();
    window.removeEventListener("jaitra:pause-camera", stop);
    closed = true;
    stream?.getTracks().forEach((t) => t.stop());
    worker?.terminate();
    video.srcObject = null;
    indicator(false);
  }
  async function start() {
    const open = (width: number, height: number) =>
      navigator.mediaDevices.getUserMedia({
        video: { width: { exact: width }, height: { exact: height }, frameRate: 30,
          ...(id ? { deviceId: { exact: id } } : {}) },
      });
    try {
      stream = await open(1280, 720);
    } catch (error) {
      if (closed || (error instanceof DOMException && error.name === "NotAllowedError")) throw error;
      stream = await open(640, 480);
    }
    if (closed) return stop();
    indicator(true);
    stream.getVideoTracks()[0].onended = stop;
    video.srcObject = stream;
    await video.play();
    if (closed) return;
    if (activeOnly) stopLearning=startFaces(video,room,()=>{},()=>{},false,false,true);
    else if (!onFrame) stopLearning=learnDuringPlay(video,room);
    if (onFaces) stopLearning=startFaces(video,room,onFaces,()=>{});
    if (onFrame) {
      const count: VideoFrameRequestCallback = (time, frame) => {
        if (closed) return;
        onFrame(frame.presentedFrames, time);
        video.requestVideoFrameCallback(count);
      };
      video.requestVideoFrameCallback(count);
    }
    worker = new Worker(new URL("camera/face-worker.js", new URL(import.meta.env.BASE_URL, location.href)));
    worker.onerror = stop;
    let sampled = -Infinity;
    worker.onmessage = ({ data }) => {
      if (data.type === "error") return stop();
      if (closed) return;
      if (data.drive && !onFrame) motionCue(data.drive.pose, data.drive.hands?.[0]);
      if (data.drive) onSample(data.drive, data.time);
      const sample: VideoFrameRequestCallback = async (time) => {
        if (closed) return;
        if (activeOnly && time - sampled < 125) {
          video.requestVideoFrameCallback(sample);
          return;
        }
        sampled = time;
        try {
          // Models look at ~200 px inputs; a 640 px frame is plenty and much cheaper to move.
          const w = video.videoWidth || 640,
            h = video.videoHeight || 480;
          const frame = await createImageBitmap(
            video,
            w > 640 ? { resizeWidth: 640, resizeHeight: Math.round((640 * h) / w), resizeQuality: "low" } : {},
          );
          if (closed) return frame.close();
          worker?.postMessage({ type: "frame", frame, time, room, drive: true, check: !!onFrame, model }, [frame]);
        } catch {
          stop();
        }
      };
      video.requestVideoFrameCallback(sample);
    };
    worker.postMessage({ type: "init", model, warmHands: !room && model !== "face" });
  }
  window.addEventListener("jaitra:pause-camera", stop);
  void start().catch(stop);
  return stop;
}
