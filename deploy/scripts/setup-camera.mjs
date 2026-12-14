import { mkdir, copyFile, cp, access, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../../", import.meta.url));
const target = join(root, "apps/ui/public/camera/vendor");
await mkdir(target, { recursive: true });
await copyFile(join(root, "node_modules/@mediapipe/tasks-vision/vision_bundle.js"), join(target, "vision_bundle.js"));
await cp(join(root, "node_modules/@mediapipe/tasks-vision/wasm"), join(target, "wasm"), { recursive: true });
const models = join(process.env.LOCALAPPDATA, "JaitraPlay", "models");
const cache = join(models, "pose_landmarker_lite.task");
try { await access(cache); }
catch {
  console.log("Downloading the local pose model (about 6 MB)…");
  const response = await fetch("https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Model download failed: ${response.status}`);
  await mkdir(models, { recursive: true });
  await writeFile(`${cache}.tmp`, new Uint8Array(await response.arrayBuffer()));
  await rename(`${cache}.tmp`, cache);
}
await copyFile(cache, join(target, "pose_landmarker_lite.task"));


// Pinned npm package includes the recognition models; runtime remains offline.
for (const model of ["tiny_face_detector_model", "face_landmark_68_model", "face_recognition_model"]) {
  for (const suffix of [".bin", "-weights_manifest.json"]) {
    await copyFile(join(root, "node_modules/@vladmandic/face-api/model", model + suffix), join(target, model + suffix));
  }
}
await copyFile(join(root, "node_modules/@vladmandic/face-api/LICENSE"), join(target, "face-api-LICENSE.txt"));
const face = join(models, "face.tflite");
try { await access(face); }
catch {
  const response = await fetch("https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite", { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error("Face model download failed");
  await writeFile(face, new Uint8Array(await response.arrayBuffer()));
}
const { createHash } = await import("node:crypto");
const { readFile } = await import("node:fs/promises");
if (createHash("sha256").update(await readFile(face)).digest("hex") !== "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f") throw new Error("Unexpected face model");
await copyFile(face, join(target, "face.tflite"));
await copyFile(join(root, "apps/ui/src/camera/tracking.mjs"), join(target, "tracking.mjs"));
await copyFile(join(root, "apps/ui/src/camera/emotion.mjs"), join(target, "emotion.mjs"));

const gesture = join(models, "gesture_recognizer.task");
try { await access(gesture); }
catch {
  const response = await fetch("https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task", { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error("Gesture model download failed");
  await writeFile(gesture + ".tmp", new Uint8Array(await response.arrayBuffer()));
  await rename(gesture + ".tmp", gesture);
}
if (createHash("sha256").update(await readFile(gesture)).digest("hex") !== "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482") throw new Error("Unexpected gesture model");
await copyFile(gesture, join(target, "gesture_recognizer.task"));
const landmarks = join(models, "face_landmarker.task");
try { await access(landmarks); }
catch {
  const response = await fetch("https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error("Face Landmarker download failed");
  await writeFile(landmarks + ".tmp", new Uint8Array(await response.arrayBuffer()));
  await rename(landmarks + ".tmp", landmarks);
}
if (createHash("sha256").update(await readFile(landmarks)).digest("hex") !== "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff") throw new Error("Unexpected face landmarker");
await copyFile(landmarks, join(target, "face_landmarker.task"));
console.log("Local camera assets ready.");
