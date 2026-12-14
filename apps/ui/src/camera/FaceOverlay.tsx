import { useEffect, useRef, useState, type RefObject } from "react";
import { FaceNames } from "./FaceNames";
import { TeachFace } from "./TeachFace";
import { startFaces, type FaceBox } from "./facePipeline";

function draw(canvas: HTMLCanvasElement, faces: FaceBox[], width: number, height: number) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);
  const scale = width/640;
  ctx.font = `bold ${20*scale}px system-ui`;
  ctx.lineWidth = 3*scale;
  for (const face of faces) {
    const left = width-face.x-face.w;
    ctx.strokeStyle = ctx.fillStyle = face.name === "Unknown" ? "#475569" : "#047857";
    ctx.beginPath();
    ctx.roundRect(left, face.y, face.w, face.h, 12*scale);
    ctx.stroke();
    const labelWidth = Math.min(width, ctx.measureText(face.name).width+20*scale);
    const x = Math.max(0, Math.min(width-labelWidth, left)), y = Math.max(0, face.y-32*scale);
    ctx.beginPath();
    ctx.roundRect(x, y, labelWidth, 32*scale, 7*scale);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.fillText(face.name, x+10*scale, y+23*scale, labelWidth-20*scale);
  }
}

export function FaceOverlay({ video, room, debug, poseLabel, adult, onChange, naming, onFaces, teach, enrollment }: {
  video: RefObject<HTMLVideoElement | null>; room: boolean; debug: boolean; poseLabel?: string;
  adult?:boolean; naming?:boolean; onChange?:(saved:boolean)=>void;
  teach?:boolean; enrollment?:boolean;
  onFaces?: (faces: FaceBox[]) => void;
}) {
  const [frame,setFrame] = useState({faces:[] as FaceBox[],width:640,height:480});
  // Bridge the two-vote delay after a successful save, without changing recognition votes.
  const preview = useRef<{track:number;name:string;until:number} | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sign, setSign] = useState("");
  const [status, setStatus] = useState("Starting face detector…");
  const callback = useRef(onFaces);
  callback.current = onFaces;
  useEffect(() => {
    let next = 0;
    return startFaces(video.current!, room, (faces, width, height, backend, hud, gesture, offline) => {
      setFrame({faces,width,height});
      setSign(gesture ?? "");
      const label = preview.current;
      const visible = label && performance.now()<label.until
        ? faces.map(f=>f.id===label.track ? {...f,name:label.name} : f) : faces;
      draw(canvas.current!, visible, width, height);
      callback.current?.(faces);
      if (performance.now() >= next) {
        next = performance.now()+250;
        const names = faces.map(f => f.name).join(", ");
        setStatus([debug ? `Face ${backend}` : "", names, offline, debug ? hud : ""].filter(Boolean).join(" · "));
      }
    }, () => setStatus("Face detector unavailable. Restart the camera."),false,!!enrollment);
  }, [video, room, debug, enrollment]);
  return <>
    <canvas ref={canvas} aria-label="Face labels" style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none"}} />
    {teach && <TeachFace faces={frame.faces} adult={!!adult} onChange={onChange}/>}
    {!teach && naming !== false && <FaceNames {...frame} adult={!!adult} onChange={onChange}
      onLabel={(track,name)=>{preview.current={track,name,until:performance.now()+1200};}}/>}
    <span style={{position:"absolute",bottom:0,left:0,background:"#0f172ade",color:"white",padding:"4px 8px",fontSize:14,pointerEvents:"none"}}>{[sign, poseLabel, status].filter(Boolean).join(" | ")}</span>
  </>;
}
