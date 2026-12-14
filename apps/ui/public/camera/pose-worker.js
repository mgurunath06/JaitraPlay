/* global Vision, importScripts, self, URL, OffscreenCanvas */
importScripts("./vendor/vision_bundle.js");
let detector;
let backend = "CPU";
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      const files = await Vision.FilesetResolver.forVisionTasks(new URL("./vendor/wasm", self.location.href).href);
      const create = delegate => Vision.PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: new URL("./vendor/pose_landmarker_lite.task", self.location.href).href, delegate },
        runningMode: "VIDEO", numPoses: 4, minPoseDetectionConfidence: 0.4,
        minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
      });
      if (data.preferGpu) {
        try {
          detector = await create("GPU");
          detector.detectForVideo(new OffscreenCanvas(640, 480), 0);
          backend = "GPU";
        } catch {
          detector?.close();
          detector = await create("CPU");
        }
      } else detector = await create("CPU");
      self.postMessage({ type: "ready", backend });
    } else if (data.type === "frame" && detector) {
      try {
        const result = detector.detectForVideo(data.frame, data.time);
        self.postMessage({ type: "result", landmarks: result.landmarks, time: data.time, backend });
      } finally { data.frame.close(); }
    }
  } catch {
    self.postMessage({ type: "error", message: "Camera recognition unavailable. Stop and try again." });
  }
};
