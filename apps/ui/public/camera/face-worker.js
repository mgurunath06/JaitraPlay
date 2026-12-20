/* global Vision, importScripts, self, URL, OffscreenCanvas, performance, btoa */
importScripts("./vendor/vision_bundle.js");
let hands, handBackend;
const driving = {};
// Time a task on a blank frame. VIDEO tasks need rising timestamps, so use 1..4 (real frames start far later).
function bench(run) {
  const blank = new OffscreenCanvas(640, 360);
  blank.getContext("2d").fillRect(0, 0, 640, 360);
  run(blank, 1);
  const start = performance.now();
  for (let ts = 2; ts <= 4; ts++) run(blank, ts);
  return (performance.now() - start) / 3;
}
const speeds = {};
// "GPU" can silently be a slow software path, so measure GPU and CPU and keep the faster one.
async function fastest(create, run, cpuOnly, label) {
  const tried = [];
  for (const delegate of cpuOnly ? ["CPU"] : ["GPU", "CPU"]) {
    let instance;
    try {
      instance = await create(delegate);
      tried.push({ instance, delegate, ms: bench((image, ts) => run(instance, image, ts)) });
    } catch { instance?.close?.(); }
  }
  tried.sort((a, b) => a.ms - b.ms);
  for (const other of tried.slice(1)) other.instance.close?.();
  speeds[label] = tried.map(t => t.delegate + ":" + Math.round(t.ms)).join(" ");
  return tried[0];
}
async function model(kind, cpu = false) {
  const asset = path => new URL("./vendor/" + path, self.location.href).href;
  const files = await Vision.FilesetResolver.forVisionTasks(asset("wasm"));
  const face = kind !== "pose";
  const task = face ? Vision.FaceLandmarker : Vision.PoseLandmarker;
  const path = face ? "face_landmarker.task" : "pose_landmarker_lite.task";
  const create = delegate => task.createFromOptions(files, {
    baseOptions:{modelAssetPath:asset(path), delegate}, runningMode:kind==="album"?"IMAGE":"VIDEO",
    ...(face ? {outputFaceBlendshapes:true, outputFacialTransformationMatrixes:true} : {}),
  });
  if (kind === "album") {
    for (const delegate of cpu ? ["CPU"] : ["GPU","CPU"]) {
      try {
        const instance = await create(delegate);
        try { instance.detect(crop); return {instance, delegate}; }
        catch { instance.close(); }
      } catch { /* Try the next available delegate. */ }
    }
    return {};
  }
  const best = await fastest(create, (instance, image, ts) => instance.detectForVideo(image, ts), cpu, kind);
  return best ? { instance: best.instance, delegate: best.delegate } : {};
}
async function driveSample(kind, frame, time) {
  const task = driving[kind] ??= await model(kind);
  try { return task.instance?.detectForVideo(frame,time); }
  catch {
    task.instance?.close();
    driving[kind] = task.delegate === "GPU" ? await model(kind,true) : {};
  }
}
let detector, tracker, Tracker, backend, bridge, Emotion;
const patch = new OffscreenCanvas(8,8);
const pixel = patch.getContext("2d",{willReadFrequently:true});
const streamId = self.crypto.randomUUID();

function shirt(frame,[x,y,w,h]) {
  if (y+h*1.85>frame.height || y<0 || x<0 || x+w>frame.width) return null;
  pixel.drawImage(frame,x+w*.15,y+h*1.35,w*.7,h*.5,0,0,8,8);
  const pixels = pixel.getImageData(0,0,8,8).data;
  const bins = Array(12).fill(0);
  for (let i=0;i<pixels.length;i+=4) {
    for (let c=0;c<3;c++) bins[c*4+(pixels[i+c]>>6)] += 1/192;
  }
  return bins;
}

// Run on the aligned crop in the background camera worker, never the game worker.
async function observation(t, time, confidence, hand, room) {
  const task = driving.album ??= await model("album");
  let face;
  try { face=task.instance?.detect(crop); }
  catch {
    task.instance?.close();
    driving.album = task.delegate === "GPU" ? await model("album",true) : {};
    return;
  }
  const points = face?.faceLandmarks[0];
  const m = face?.facialTransformationMatrixes[0]?.data;
  const scores = Object.fromEntries((face?.faceBlendshapes[0]?.categories ?? []).map(c=>[c.categoryName,c.score]));
  if (!points || !m || !Object.keys(scores).length) return;
  const visible = [33,263,1,133,362].every(i=>{
    const p=points[i];
    return p.x>.02 && p.x<.98 && p.y>.02 && p.y<.98 && (p.presence??1)>.6;
  });
  const [x,y,w,h,a,b,c,d,n,k] = t.raw;
  const dx=c-a,dy=d-b,scale=35.24/(dx*dx+dy*dy);
  const noseError=Math.hypot(112*points[1].x-38.3-scale*((n-a)*dx+(k-b)*dy),
    112*points[1].y-51.6-scale*((k-b)*dx-(n-a)*dy));
  const active=(...names)=>names.some(name=>scores[name]>.38);
  const expression=active("tongueOut","cheekPuff")?"puff":active("mouthFrownLeft","mouthFrownRight","browDownLeft","browDownRight")?"frown":
    active("mouthSmileLeft","mouthSmileRight")?"smile":active("jawOpen")?"open":
    active("eyeBlinkLeft","eyeBlinkRight","eyeSquintLeft","eyeSquintRight")?"squint":"neutral";
  return {scores, sample:{track:streamId+"-"+t.chain,time,size:Math.min(w,h),expression,
    yaw:Math.atan2(m[8],m[10])*180/Math.PI,pitch:Math.asin(Math.max(-1,Math.min(1,-m[9])))*180/Math.PI,
    distance:room || w<100?"room":"desk",
    clear:visible && !hand && confidence>=.85 && noseError<12 && Math.hypot(dx,dy)>20 &&
      n>x && n<x+w && k>y && k<y+h}};
}
const crop = new OffscreenCanvas(112, 112);
const ctx = crop.getContext("2d",{willReadFrequently:true});

function align(frame, [, , , , x, y, u, v]) {
  // Map BlazeFace eye centres to the ArcFace 112px template.
  const dx = u-x, dy = v-y, scale = 35.24 / (dx*dx + dy*dy);
  ctx.resetTransform();
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, 112, 112);
  ctx.translate(38.3, 51.6);
  ctx.transform(dx*scale, -dy*scale, dy*scale, dx*scale, 0, 0);
  ctx.translate(-x, -y);
  ctx.drawImage(frame, 0, 0);
}

function quality() {
  const data = ctx.getImageData(16,18,80,78).data;
  const gray = [];
  for (let i=0;i<data.length;i+=4) gray.push((data[i]+data[i+1]+data[i+2])/3);
  let light=0, sum=0, squared=0;
  for (let i=81;i<gray.length-81;i++) {
    light+=gray[i];
    const lap=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-80]-gray[i+80];
    sum+=lap; squared+=lap*lap;
  }
  const count=gray.length-162;
  return light/count>25 && light/count<235 && squared/count-(sum/count)**2>=65;
}

async function jpeg() {
  const blob = await crop.convertToBlob({ type: "image/jpeg", quality: 0.94 });
  return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
}

async function init() {
  ({ Tracker, bridge } = await import("./vendor/tracking.mjs"));
  ({ Emotion } = await import("./vendor/emotion.mjs"));
  tracker = new Tracker();
  const asset = path => new URL("./vendor/" + path, self.location.href).href;
  const files = await Vision.FilesetResolver.forVisionTasks(asset("wasm"));
  for (const delegate of ["GPU", "CPU"]) {
    try {
      detector = await Vision.FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: asset("face.tflite"), delegate }, runningMode: "VIDEO",
      });
      const blank = new OffscreenCanvas(640, 480);
      blank.getContext("2d").fillRect(0, 0, 640, 480);
      detector.detectForVideo(blank, 0);
      backend = delegate;
      return;
    } catch (error) {
      detector?.close();
      if (delegate === "CPU") throw error;
    }
  }
}

async function initHands(cpuOnly) {
  const asset = path => new URL("./vendor/" + path, self.location.href).href;
  const files = await Vision.FilesetResolver.forVisionTasks(asset("wasm"));
  const best = await fastest(delegate => Vision.GestureRecognizer.createFromOptions(files, {
    baseOptions: { modelAssetPath: asset("gesture_recognizer.task"), delegate },
    runningMode: "VIDEO", numHands: 2,
    minHandDetectionConfidence: 0.3,
    minHandPresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  }), (instance, image, ts) => instance.recognizeForVideo(image, ts), cpuOnly, "hands");
  hands = best?.instance;
  handBackend = best?.delegate ?? "offline";
}

async function processFrame(frame, time, room, drive, check, only, learn, enrollment) {
  const useHands = (learn || enrollment || !room) && only !== "face";
  if (useHands && !handBackend) await initHands();
  const start = performance.now();
  const detections = !drive || check ? detector.detectForVideo(frame, time).detections : [];
  const detected = performance.now();
  let result = null;
  if (useHands && hands) {
    try {
      result = hands.recognizeForVideo(frame, time);
    } catch {
      hands.close();
      hands = undefined;
      if (handBackend === "GPU") await initHands(true);
      else handBackend = "offline";
    }
  }
  const handMs = performance.now() - detected;
  if (drive) {
    const faceStart = performance.now();
    const face = only === "hands" || only === "pose" ? undefined : await driveSample("face",frame,time);
    const faceMs = performance.now() - faceStart;
    const pose = room ? (await driveSample("pose",frame,time))?.landmarks[0] : undefined;
    const scores = Object.fromEntries((face?.faceBlendshapes[0]?.categories ?? []).map(c => [c.categoryName,c.score]));
    self.postMessage({type:"result",time,drive:{handMs,scores,pose,width:frame.width,faceDevice:backend,
      handsRan:!!result,landmarkerRan:!!face,matrix:face?.facialTransformationMatrixes[0]?.data,
      world:result?.worldLandmarks,
      hands:result?.landmarks, signs:result?.gestures.map(g => g[0]), aspect:frame.width/frame.height,
      backend:driving.face?.delegate, handBackend, faceMs, speeds:JSON.stringify(speeds)}});
    return;
  }
  const boxes = detections.map(({ boundingBox: b, keypoints }) =>
    [b.originX, b.originY, b.width, b.height, ...keypoints.flatMap(p => [p.x*frame.width, p.y*frame.height])]);
  let pose;
  if (tracker.tracks.some(t => t.shirt && !boxes.some(box =>
    Math.hypot(box[0]-t.raw[0], box[1]-t.raw[1]) < t.raw[2]*.4))) {
    const last = tracker.poseAt ?? -Infinity;
    if (time-last >= 200) {
      tracker.poseAt=time;
      tracker.pose=(await driveSample("pose",frame,time))?.landmarks[0];
    }
    pose=tracker.pose;
  }
  const patches=new Map();
  const appearance=box=>{
    if (!patches.has(box)) patches.set(box,shirt(frame,box));
    return patches.get(box);
  };
  const visible = tracker.update(boxes, time, appearance, ([x,y,w,h]) =>
    [11,12].every(i=>(pose?.[i]?.visibility ?? 0)>.55) &&
    Math.abs((pose[11].x+pose[12].x)/2*frame.width-x-w/2)<w*.65 &&
    Math.abs((pose[11].y+pose[12].y)/2*frame.height-y-h*1.6)<h*.8);
  const track = performance.now() - detected - handMs;
  const faces = [];
  for (const [index,t] of visible.entries()) {
    const [x,y,w,h,a,b,c,d] = t.box;
    // Any selected track can enroll. Use raw landmarks for alignment while the box smooths.
    const centred = x >= 0 && y >= 0 && x+w <= frame.width && y+h <= frame.height;
    const bigEnough = w >= 64;
    const eyes = Math.hypot(c-a,d-b) > 20;
    const good = centred && bigEnough && eyes;
    if (!good || !t.anchor || time-t.previous > 500 ||
        t.raw.slice(0,8).some((v,i) => Math.abs(v-t.anchor[i]) > w*.16)) {
      t.anchor = good ? t.raw : null;
      t.since = time;
    }
    t.previous = time;
    const steady = good && time-t.since >= 200;
    const hint = !bigEnough ? "closer" : !centred ? "centre" : !eyes ? "look" : steady ? "" : "still";
    if (t.moodChain !== t.chain) {
      t.emotion = t.mood = undefined;
      t.moodChain = t.chain;
    }
    const face = { id:t.id, x,y,w,h, personId:t.identity.personId,
      name:t.identity.name ?? (t.identity.checked ? "Unknown" : "Checking…"),
      jitter:t.jitter, steady, hint, chain:t.chain, emotion:t.emotionAt+1400>=time ? t.mood : undefined };
    if (t.raw.length>=10 && eyes) {
      const offset=(t.raw[8]-t.raw[4])/Math.max(1,t.raw[6]-t.raw[4])-.5;
      face.angle=Math.max(-2,Math.min(2,Math.round(4*offset)));
    }
    if (t.identity.name) bridge(t,appearance(t.raw),time);
    if (t.chain && good && t.raw.length>=10 && time>=t.due) {
      t.due=time+250;
      align(frame,t.raw);
      if (quality()) {
        const overlaps = p=>p.x*frame.width>x && p.x*frame.width<x+w && p.y*frame.height>y && p.y*frame.height<y+h;
        const occluded = result?.landmarks.some(points=>points.some(overlaps));
        const detail=await observation(t,time,detections[index].categories?.[0]?.score,occluded,room);
        const sample=detail?.sample;
        if (sample?.clear && Math.abs(sample.yaw)<=65 && Math.abs(sample.pitch)<=45) {
          if (!t.pending) {
            face.crop=await jpeg();
            if (learn && result) face.observation=sample;
            t.pending=true;
            t.pendingScores=detail.scores;
          }
          if (enrollment && steady) {
            face.capture=face.crop ?? await jpeg();
            face.view=sample;
            const near=result?.gestures.findIndex((_,i)=>result.landmarks[i].some(p=>
              Math.abs(p.x*frame.width-x-w/2)<w*1.65 && Math.abs(p.y*frame.height-y-h/2)<h*1.5)) ?? -1;
            face.hand=result?.gestures[near]?.[0]?.categoryName;
            face.handX=result?.landmarks[near]?.[0]?.x;
          }
        }
      }
    }
    faces.push(face);
  }
  for (const t of tracker.tracks) {
    if (!t.carried || !t.identity.name) continue;
    const [x,y,w,h]=t.box;
    faces.push({id:t.id,x,y,w,h,name:t.identity.name,personId:t.identity.personId,steady:false,jitter:0});
  }
  self.postMessage({ type:"result", result, handBackend, handMs, faces, detect:detected-start, track, backend,
    emotionBackend:driving.album?.delegate,time });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      if (!data.model) await init();
      if (data.warmHands) await initHands(data.cpuOnly);
      self.postMessage({ type:"ready", backend });
    } else if (data.type === "frame") {
      const process = () => processFrame(data.frame, data.time, data.room, data.drive, data.check, data.model, data.learn, data.enrollment);
      try {
        if (data.learn && self.scheduler?.postTask) await self.scheduler.postTask(process,{priority:"background"});
        else await process();
      }
      finally { data.frame.close(); }
    } else if (data.type === "vote") {
      const t = tracker.tracks.find(t => t.id === data.id);
      if (t) {
        if (data.chain !== t.chain || !t.chain) return;
        t.pending = false;
        if (data.ok && (!data.personId || data.personId!==t.rejected)) {
          t.identity.vote(data.name, data.time, data.personId ?? data.name, data.weight);
        }
        // The display name survives brief misses. Expressions require a matching crop.
        if (data.ok && data.personId==="jaitra" && t.identity.personId==="jaitra" && t.pendingScores) {
          t.emotion ??=new Emotion();
          t.mood=t.emotion.update(t.pendingScores,data.time);
          t.emotionAt=data.time;
        } else {
          t.emotion=t.mood=undefined;
        }
        t.pendingScores=undefined;
      }
    } else if (data.type==="reject") {
      const t=tracker.tracks.find(t=>t.id===data.id && t.identity.personId===data.personId);
      if (t) {
        t.rejected=data.personId;
        t.identity.reject(data.personId);
        t.emotion=undefined;
        t.mood=undefined;
      }
    }
  } catch (error) {
    self.postMessage({ type:"error", message:String(error) });
  }
};
