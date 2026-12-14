// Electron camera check with an isolated profile and read-only Core probes.
const {app, BrowserWindow, session} = require("electron");
const {createServer} = require("node:http");
const {readFile} = require("node:fs/promises");
const {spawnSync} = require("node:child_process");
const path = require("node:path");

const root=path.resolve(__dirname,"../..");
const owner=process.argv.includes("--owner");
const baseline=process.argv.includes("--baseline");
const profile=path.join(root,".tools","livecheck-runtime");
app.setPath("userData",profile);
app.setPath("sessionData",profile);
let win, timeout;
const assets=path.join(root,"apps/ui/public");
const ref=process.env.JAITRA_BASELINE_REF || "HEAD";
const source=baseline ? spawnSync("git",["show",ref+":apps/ui/public/camera/face-worker.js"],{cwd:root}).stdout : undefined;
const tracking=baseline ? spawnSync("git",["show",ref+":apps/ui/src/camera/tracking.mjs"],{cwd:root}).stdout : undefined;
const core="http://127.0.0.1:8765";
const types={".js":"text/javascript",".mjs":"text/javascript",".wasm":"application/wasm"};

async function run() {
  const label=document.getElementById("label");
  const video=document.querySelector("video");
  const worker=new Worker("/camera/face-worker.js");
  let stream, start, last, first=null, flips=0, frames=0, falseJaitra=0, errors=0;
  const times=[], detection=[], embedding=[];
  let device="", backend="", emotionBackend="", coreProvider="", landmarker="";
  let emptyFrames=0, drivePending=false;
  const vision=new Worker("/camera/face-worker.js");
  const visionReady=new Promise(resolve=>vision.onmessage=e=>{if(e.data.type==="ready") resolve();});
  vision.postMessage({type:"init",model:"face"});
  function report(error) {
    stream?.getTracks().forEach(t=>t.stop());
    worker.terminate();
    vision.terminate();
    const p95=values=>values.length ? Math.round([...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]*10)/10 : null;
    window.report({error, mode:window.owner ? "owner" : "empty room",device,frames,emptyFrames,
      falseJaitra,flips,firstConfirmMs:first,frameP95Ms:p95(times),detectP95Ms:p95(detection),
      embedP95Ms:p95(embedding),backend,emotionBackend,landmarker,coreProvider,errors});
  }
  vision.addEventListener("message",({data})=>{
    if(data.type==="ready") return;
    drivePending=false;
    landmarker=data.drive?.backend || landmarker;
  });
  async function frame(time) {
    start ??= time;
    if(time-start>(window.owner ? 60000 : 10000)) return report();
    try {
      const image=await createImageBitmap(video,{resizeWidth:640,resizeHeight:Math.round(640*video.videoHeight/video.videoWidth)});
      worker.postMessage({type:"frame",frame:image,time,room:false,enrollment:window.owner},[image]);
      if (!drivePending && frames%15===0) {
        drivePending=true;
        const probe=await createImageBitmap(video,{resizeWidth:640,resizeHeight:Math.round(640*video.videoHeight/video.videoWidth)});
        vision.postMessage({type:"frame",frame:probe,time,room:false,drive:true,model:"face"},[probe]);
      }
    } catch(error) { report(String(error)); }
  }
  worker.onerror=e=>report(e.message);
  worker.onmessage=async ({data})=>{
    if(data.type==="ready") {
      backend=data.backend;
      video.requestVideoFrameCallback(frame);
      return;
    }
    if(data.type!=="result") return report(data.message || "Worker error");
    frames++;
    times.push(performance.now()-data.time);
    detection.push(data.detect);
    emotionBackend=data.emotionBackend || emotionBackend;
    const faces=data.faces;
    if(!faces.length) emptyFrames++;
    const known=faces.some(f=>f.name==="Jaitra");
    if(known && !window.owner) falseJaitra++;
    if(known && first===null) first=Math.round(data.time-start);
    if(first!==null && last!==undefined && last!==known) flips++;
    last=known;
    label.textContent=known ? "Jaitra "+(faces.find(f=>f.name==="Jaitra")?.emotion?.label || "") : faces.length ? faces[0].name : "Camera on";
    for(const f of faces) if(f.crop) {
      const at=performance.now();
      fetch("/probe",{method:"POST",body:JSON.stringify({crops:[f.crop]})}).then(async r=>{
        if(!r.ok) throw Error("Core "+r.status);
        const {results:[match]}=await r.json();
        coreProvider=match.provider;
        embedding.push(performance.now()-at);
        worker.postMessage({type:"vote",id:f.id,chain:f.chain,time:data.time,...match,ok:true});
      }).catch(()=>{errors++;worker.postMessage({type:"vote",id:f.id,chain:f.chain,time:data.time,ok:false});});
    }
    video.requestVideoFrameCallback(frame);
  };
  try {
    const open=id=>navigator.mediaDevices.getUserMedia({audio:false,video:{
      ...(id ? {deviceId:{exact:id}} : {}),width:{ideal:640},height:{ideal:480},
    }});
    stream=await open();
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="videoinput");
    const preferred=devices.find(d=>/emeet/i.test(d.label));
    if (preferred && !/emeet/i.test(stream.getVideoTracks()[0].label)) {
      stream.getTracks().forEach(t=>t.stop());
      stream=await open(preferred.deviceId);
    }
    device=stream.getVideoTracks()[0].label;
    video.srcObject=stream;
    await video.play();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=112;
    const ctx=canvas.getContext("2d");
    const gradient=ctx.createLinearGradient(0,0,112,112);
    gradient.addColorStop(0,"#181818");gradient.addColorStop(1,"#ddd");
    ctx.fillStyle=gradient;ctx.fillRect(0,0,112,112);
    const at=performance.now();
    try {
      const r=await fetch("/probe",{method:"POST",body:JSON.stringify({crops:[canvas.toDataURL("image/jpeg").split(",")[1]]})});
      if(!r.ok) throw Error("Core "+r.status);
      const {results:[probe]}=await r.json();
      coreProvider=probe.provider;
      embedding.push(performance.now()-at);
      if(probe.name) errors++;
    } catch {errors++;}
    await visionReady;
    worker.postMessage({type:"init",warmHands:true});
  } catch(error) { report(String(error)); }
}

const server=createServer(async (req,res)=>{
  try {
    if(req.url==="/health") {
      const response=await fetch(core+"/api/v1/health",{signal:AbortSignal.timeout(5000)});
      res.writeHead(response.status); return res.end(String(response.ok));
    }
    if(req.url==="/probe" && req.method==="POST") {
      let body="";
      for await(const chunk of req) {
        body+=chunk;
        if(body.length>100000) {res.writeHead(413);return res.end();}
      }
      const {crops}=JSON.parse(body);
      const response=await fetch(core+"/api/v1/identity/embed",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({crops}),
        signal:AbortSignal.timeout(15000),
      });
      res.writeHead(response.status,{"Content-Type":"application/json"});
      return res.end(await response.text());
    }
    if(req.url==="/") {
      res.writeHead(200,{"Content-Type":"text/html"});
      return res.end(`<!doctype html><meta charset="utf-8"><title>Camera live check</title>
        <main style="font:24px system-ui"><p id="label">Starting camera…</p>
        <video muted autoplay playsinline style="width:100%;transform:scaleX(-1)"></video></main>
        <script>window.owner=${owner};window.report=data=>console.log("LIVECHECK "+JSON.stringify(data));
        (${run.toString()})();</script>`);
    }
    if(!/^\/camera\/[\w./-]+$/.test(req.url) || req.url.includes("..")) {res.writeHead(404);return res.end();}
    const file=path.join(assets,req.url);
    const override=req.url==="/camera/face-worker.js" ? source : req.url==="/camera/vendor/tracking.mjs" ? tracking : undefined;
    const data=override ?? await readFile(file);
    res.writeHead(200,{"Content-Type":types[path.extname(file)] || "application/octet-stream"});
    res.end(data);
  } catch {res.writeHead(503);res.end();}
});

function finish(report) {
  clearTimeout(timeout);
  console.log(JSON.stringify({...report,baseline}));
  if(win && !win.isDestroyed()) win.destroy();
  server.close();
  app.exit(report.error ? 1 : 0);
}
app.whenReady().then(()=>{
  server.listen(0,"127.0.0.1",async ()=>{
    const origin="http://127.0.0.1:"+server.address().port;
    session.defaultSession.setPermissionRequestHandler((_,permission,allow,details)=>allow(permission==="media" && details.requestingUrl.startsWith(origin+"/")));
    session.defaultSession.setPermissionCheckHandler((_,permission,requestOrigin)=>permission==="media" && requestOrigin===origin);
    win=new BrowserWindow({show:false,width:720,height:600,webPreferences:{backgroundThrottling:false}});
    win.once("ready-to-show",()=>win.showInactive());
    win.webContents.on("console-message",event=>{
      if(!event.message?.startsWith("LIVECHECK ")) return;
      finish(JSON.parse(event.message.slice(10)));
    });
    timeout=setTimeout(()=>finish({error:"Camera check timed out"}),owner ? 95000 : 45000);
    const health=await fetch(origin+"/health").catch(()=>null);
    console.log("Core reachable:",!!health?.ok);
    await win.loadURL(origin);
  });
}).catch(error=>finish({error:String(error)}));
