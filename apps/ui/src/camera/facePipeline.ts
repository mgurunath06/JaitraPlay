import { faceCue } from "./engagement";
import { coreFetch } from "../app/coreFetch";
import { candidates, GestureGate } from "./gestures";
import type { GestureRecognizerResult } from "@mediapipe/tasks-vision";
import { reactMimo, speakMimo } from "../components/mimo";
import { tuning } from "./tuning";

export type EmotionLabel = "happy" | "sad" | "surprised" | "upset" | "tired" | "neutral";
export type Mood = {label:EmotionLabel; confidence:number};

export interface FaceBox {
  x: number; y: number; w: number; h: number; id: number;
  name: string; personId?: string; capture?: string; steady: boolean; jitter: number; crop?: string;
  /** Enrollment guidance for each face: closer | centre | look | still | "" */
  angle?:number; hint?: string; observation?:unknown; chain?:number|null; emotion?:Mood;
  view?:{track:string; time:number; yaw:number; pitch:number; expression:string; size:number; clear:boolean; distance:string};
  hand?:string; handX?:number;
}
interface Frame {
  result?: GestureRecognizerResult; handBackend: string; handMs: number;
  type: string; backend: string; faces: FaceBox[]; time: number; detect: number; track: number;
}
interface Matches { results: { name: string | null; personId?: string; provider: string; similarity?:number }[] }

const offlineReasons: Readonly<Record<string, string>> = {
  CORE_NOT_RUNNING: "Core is not running",
  CORE_UNREACHABLE: "Core could not be reached",
  CORE_TIMEOUT: "Core did not answer in time",
  MISSING_CORE_BRIDGE: "Core connection is missing",
  FACE_MODEL_MISSING: "face model is missing",
  FACE_MODEL_UNREADABLE: "face model could not be read",
  FACE_MODEL_LOAD_FAILED: "face model failed to load",
  FACE_WORKER_STOPPED: "face model stopped during inference",
  FACE_ENGINE_UNAVAILABLE: "face inference failed",
  PEOPLE_PROFILES_UNREADABLE: "people profiles could not be read",
  IDENTITY_PROFILE_UNREADABLE: "identity profile could not be read",
  INVALID_FACE_CROP: "face crop could not be read",
};

function recognitionMessage(error: unknown) {
  // Electron prefixes a rejected IPC error with its channel and exception name.
  const code = error instanceof Error ? error.message.match(/\b[A-Z_]+$/)?.[0] : undefined;
  return `Recognition offline (${offlineReasons[code ?? ""] ?? "Core returned an unexpected response"})`;
}

export async function requestFaces(crops: string[], enroll: boolean | {id:string; name:string; relationship?:string; nickname?:string|null; append?:boolean; angles?:number[]; views?:FaceBox["view"][]} | {verify:string} | {observation:unknown} = false) {
  if (window.jaitra?.faces) return window.jaitra.faces(crops, enroll);
  if (!import.meta.env.DEV) throw Error("MISSING_CORE_BRIDGE");
  const options = enroll === true ? {id:"jaitra", name:"Jaitra"} : enroll || {};
  const id = "id" in options ? options.id : undefined;
  if (id !== undefined && (typeof id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(id))) throw Error("Invalid ID");
  const body = {...options, crops, id:undefined};
  const response = await coreFetch("/api/v1/identity/" + (id ? `people/${id}/enroll` : "embed"), {
    method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
    body: JSON.stringify(body),
  }, 15000).catch((error: unknown) => {
    throw Error(error instanceof Error && error.name === "TimeoutError" ? "CORE_TIMEOUT" : "CORE_UNREACHABLE");
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { detail?: unknown } | null;
    throw Error(typeof data?.detail === "string" ? data.detail : "CORE_REQUEST_FAILED");
  }
  return response.json() as Promise<unknown>;
}

function createDetector(warmHands: boolean) {
  const worker = new Worker(new URL("camera/face-worker.js", new URL(import.meta.env.BASE_URL, window.location.href)));
  const ready = new Promise<void>((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({data}) => data.type === "ready" ? resolve() : reject(Error("Detector failed"));
    worker.postMessage({type:"init", warmHands});
  });
  return {worker, ready};
}

let warm: ReturnType<typeof createDetector> | undefined;
export function warmFaces(warmHands = true) {
  if (warm || typeof Worker === "undefined") return;
  const detector = createDetector(warmHands);
  warm = detector;
  void detector.ready.catch(() => {
    if (warm === detector) { detector.worker.terminate(); warm = undefined; }
  });
}

type GameExpression = Exclude<EmotionLabel, "upset" | "tired">;
let expression: GameExpression | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

/** Read the latest confident expression from the active game camera. */
export function gameExpression() { return expression; }

function publishExpression(label?: EmotionLabel) {
  clearTimeout(expiry);
  expression = label === "upset" || label === "tired" ? undefined : label;
  if (expression) expiry = setTimeout(() => { expression = undefined; }, 1400);
}

export function startFaces(video: HTMLVideoElement, room: boolean,
  display: (faces: FaceBox[], width: number, height: number, backend: string, hud: string, gesture?: string, offline?: string) => void,
  fail: () => void, learn = false, enrollment = false, play = false) {
  const {worker, ready} = warm ?? createDetector(learn || enrollment || !room);
  warm = undefined;
  let closed = false, callback = 0, last = performance.now(), frames = 0, fps = 0;
  let provider = "waiting", latency = 0, offline = "";
  let mood:EmotionLabel|undefined, moodSince=0, lastReaction=-Infinity, lastCount=-Infinity;
  const reject = (event:Event) => worker.postMessage({type:"reject", ...(event as CustomEvent).detail});
  if (enrollment) window.addEventListener("jaitra:reject-face",reject);
  const gate = new GestureGate();
  const width = room ? 1280 : 640;
  const height = Math.round(width * video.videoHeight / video.videoWidth);
  const stop = () => {
    closed = true;
    if (callback) video.cancelVideoFrameCallback(callback);
    if (play) publishExpression();
    worker.terminate();
    if (enrollment) window.removeEventListener("jaitra:reject-face",reject);
  };
  const error = () => { if (!closed) { stop(); fail(); } };
  let sampled = -Infinity;
  function schedule() {
    callback = video.requestVideoFrameCallback(async time => {
      try {
        if (play && time-sampled<100) { schedule(); return; }
        sampled=time;
        const frame = await createImageBitmap(video, {resizeWidth:width, resizeHeight:height, resizeQuality:"low"});
        if (closed) { frame.close(); return; }
        worker.postMessage({type:"frame", frame, time, room, learn, enrollment}, [frame]);
      } catch { error(); }
    });
  }
  async function recognise(face: FaceBox, time: number) {
    const start = performance.now();
    let name = null, personId, weight = 1, ok = false;
    try {
      const {results} = await requestFaces([face.crop!], face.observation ? {observation:face.observation} : false) as Matches;
      provider = results[0].provider.replace("ExecutionProvider", "");
      name = results[0].name;
      personId = results[0].personId;
      weight = name ? Math.max(.65, results[0].similarity ?? 1) : .8;
      ok = true;
      latency = performance.now()-start;
      offline = "";
    } catch (error) {
      provider = "offline";
      latency = performance.now()-start;
      offline = recognitionMessage(error);
    }
    if (!closed) worker.postMessage({type:"vote", id:face.id, chain:face.chain, name, personId, time, weight, ok});
  }
  void ready.then(() => {
    if (closed) return;
    worker.onerror = error;
    worker.onmessage = ({data}: MessageEvent<Frame>) => {
      if (closed) return;
      if (data.type !== "result") { error(); return; }
      const elapsed = performance.now()-last;
      frames++;
      if (elapsed >= 1000) { fps = Math.round(frames*1000/elapsed); frames = 0; last = performance.now(); }
      for (const face of data.faces) if (face.crop) void recognise(face, data.time);
      const jaitra = data.faces.filter(f=>f.personId==="jaitra");
      const emotion = jaitra.length===1 ? jaitra[0].emotion : undefined;
      const label = emotion && emotion.confidence>=.6 ? emotion.label : undefined;
      if (mood!==label) { mood=label; moodSince=data.time; }
      if (label && data.time-moodSince>=1800 && data.time-lastCount>=60000) {
        lastCount=data.time;
        void tuning("POST",{emotion:label}).catch(()=>{});
      }
      if (play && label && data.time-moodSince>=3000 && data.time-lastReaction>=120000) {
        if (label==="happy") { reactMimo("encourage"); lastReaction=data.time; }
        if (["tired","upset","sad"].includes(label)) {
          speakMimo("Shall we take a break?");
          lastReaction=data.time;
        }
      }
      if (play) {
        publishExpression(label);
        const expression = gameExpression();
        if (expression) faceCue(expression === "happy");
        schedule();
        return;
      }
      const jitter = Math.max(0,...data.faces.map(f => f.jitter));
      const gesture = gate.update(data.result ? candidates(data.result, data.faces, width, height) : [], data.time);
      const hands = room ? "" : ` hands ${data.handBackend} ${data.handMs?.toFixed(1)} ms`;
      display(data.faces, width, height, data.backend,
        `${fps} fps · detect ${data.detect.toFixed(1)} ms · track ${data.track.toFixed(1)} ms · recognise ${provider} ${latency.toFixed(1)} ms · jitter ${jitter.toFixed(1)} px${hands}`, data.handBackend === "offline" ? "Hands offline" : gesture, offline);
      schedule();
    };
    schedule();
  }).catch(error);
  return stop;
}

export function learnDuringPlay(video:HTMLVideoElement,room:boolean) {
  if (!video.requestVideoFrameCallback || typeof Worker==="undefined") return;
  let closed=false;
  let stop: (()=>void) | undefined;
  async function start() {
    const enabled=window.jaitra?.people ? await window.jaitra.people("album","learning")
      : import.meta.env.DEV && await coreFetch("/api/v1/identity/learning",{cache:"no-store"}).then(r=>r.ok && r.json());
    if (!closed) stop=startFaces(video,room,()=>{},()=>{},enabled===true,false,true);
  }
  void start().catch(()=>{}); // A missing core must not stop game input.
  return ()=>{closed=true;stop?.();};
}
