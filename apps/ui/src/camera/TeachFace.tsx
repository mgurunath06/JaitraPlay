import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { speakMimo } from "../components/mimo";
import { peopleRequest } from "../identity/people";
import { blank, metadata, type Person } from "../identity/Relationship";
import { requestFaces, type FaceBox } from "./facePipeline";

type View = NonNullable<FaceBox["view"]>;
type Lesson = {
  track?:string; id?:number; target?:string; started:number; next:number;
  crops:string[]; views:View[]; angles:number[]; handX?:number; waved?:boolean;
};
type Step = [string, string, (face:FaceBox, view:View, lesson:Lesson)=>boolean];
const steps:Step[] = [
  ["🙂", "Look straight at Mimo.", (_,v)=>Math.abs(v.yaw)<15 && Math.abs(v.pitch)<20],
  ["⬅️", "Turn a little to your left.", (_,v)=>v.yaw>15 && v.yaw<48],
  ["➡️", "Turn a little to your right.", (_,v)=>v.yaw< -15 && v.yaw> -48],
  ["⬆️", "Point your chin a little up.", (_,v,s)=>v.pitch<s.views[0].pitch-12],
  ["⬇️", "Point your chin a little down.", (_,v,s)=>v.pitch>s.views[0].pitch+12],
  ["😄", "Smile big for Mimo.", (_,v)=>v.expression==="smile"],
  ["😮", "Open your mouth wide.", (_,v)=>v.expression==="open"],
  ["👍", "Show a thumbs up next to your cheek.", f=>f.hand==="Thumb_Up"],
  ["👋", "Wave to Mimo.", (f,_,s)=>f.hand==="Open_Palm" && !!s.waved],
  ["👓", "Take a step back. If you wear glasses or a cap, try it the other way.", (_,v,s)=>v.size < s.views[0].size*.83],
];
const relations = [["👩","mother"],["👨","father"],["👵","grandmother"],["👴","grandfather"],["🧒","sibling"],["🤝","friend"],["🙂","other"]];

export function TeachFace({faces, adult, onChange}:{faces:FaceBox[]; adult:boolean; onChange?:(saved:boolean)=>void}) {
  const session=useRef<Lesson|null>(null);
  const visitors=useRef(new Map<number,number>());
  const [offer,setOffer]=useState(false);
  const [person,setPerson]=useState(blank);
  const [profiles,setProfiles]=useState<Person[]>([]);
  const [step,setStep]=useState<number>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const active=step!==undefined;
  const done=step===steps.length;
  function end(text="") {
    session.current=null;
    setStep(undefined);
    setMessage(text);
    setBusy(false);
  }
  async function start(face?:FaceBox, correct=false) {
    setBusy(true);
    setMessage("");
    try {
      const known=(await peopleRequest("get") as Person[]).map(metadata);
      setProfiles(known);
      setPerson(!correct ? known.find(p=>p.id===face?.personId) ?? blank : blank);
      if (correct && face) {
        window.dispatchEvent(new CustomEvent("jaitra:reject-face",{detail:{id:face.id,personId:face.personId}}));
      }
      const now=performance.now();
      session.current={id:face?.id, target:correct ? undefined : face?.personId, crops:[],views:[],angles:[],started:now,next:now+3500};
      setStep(0);
      speakMimo(steps[0][1]);
    } catch { end("Mimo could not open Remember people."); }
    finally { setBusy(false); }
  }
  useEffect(()=>{
    if (!active || done) return;
    const timer=window.setTimeout(()=>end("Let's try again with one person in good light."),120000);
    return ()=>window.clearTimeout(timer);
  },[active,done]);
  useEffect(()=>{
    const s=session.current;
    const now=performance.now();
    if (!s) {
      const unknown=faces.filter(f=>f.name==="Unknown" && f.steady);
      visitors.current=new Map(unknown.map(f=>[f.id,visitors.current.get(f.id) ?? now]));
      setOffer(unknown.some(f=>now-(visitors.current.get(f.id) ?? now)>=4500));
      return;
    }
    const next=steps[s.views.length];
    if (!next || faces.length!==1 || now-s.started>120000) return;
    const [face]=faces;
    if (s.id!==undefined && face.id!==s.id) return;
    if (s.target && face.personId && face.personId!==s.target) return;
    if (!face.view || !face.capture || !face.steady) return;
    if (s.track && s.track!==face.view.track) {
      end("I lost sight of you. Let's start again.");
      return;
    }
    if (s.views.length===8 && face.hand==="Open_Palm" && face.handX!==undefined) {
      s.handX ??=face.handX;
      s.waved ||= Math.abs(face.handX-s.handX)>.04;
    }
    if (now<s.next || !next[2](face,face.view,s) || s.crops.includes(face.capture)) return;
    s.id=face.id;
    s.track=face.view.track;
    s.views.push(face.view);
    s.crops.push(face.capture);
    s.angles.push(Math.max(-2,Math.min(2,Math.round(face.view.yaw/25))));
    s.next=now+5000;
    setStep(s.views.length);
    speakMimo(steps[s.views.length]?.[1] ?? "All done. What's your name?");
  },[faces]);
  async function save() {
    const s=session.current;
    const name=person.name.trim();
    if (!s || !name) return;
    const old=profiles.find(p=>p.name.toLowerCase()===name.toLowerCase());
    const id=person.id || old?.id || (name.toLowerCase()==="jaitra" ? "jaitra" : crypto.randomUUID());
    setBusy(true);
    try {
      await requestFaces(s.crops,{...person,name,id,append:true,angles:s.angles,views:s.views});
      end("I know "+name+" ✅");
      if (id==="jaitra") onChange?.(true);
    } catch {
      setMessage("Mimo couldn't save these views. Try again or ask a grown-up.");
    } finally { setBusy(false); }
  }
  return <>
    {!active && adult && <div className="face-message">
      <button disabled={busy} onClick={()=>void start(faces.length===1 && faces[0].personId ? faces[0] : undefined)}>Teach Mimo who this is</button>
      {offer && <span>Who is this? Want to teach me?</span>}
      {faces.filter(f=>f.personId).map(f=><button key={f.id} disabled={busy} onClick={()=>void start(f,true)} aria-label={`That's not me: ${f.name}`}>That's not me</button>)}
      {message && <span role="status">{message}</span>}
    </div>}
    {!adult && !active && offer && <p className="face-message">Who is this? Ask a grown-up to teach Mimo.</p>}
    {active && !done && <div className="face-message" role="status">
      <span role="progressbar" aria-label="Face lesson" aria-valuenow={step} aria-valuemax={steps.length}
        style={{display:"inline-grid",placeItems:"center",width:56,height:56,borderRadius:"50%",fontSize:26,
          background:`radial-gradient(#123 58%,transparent 60%),conic-gradient(#34d399 ${step*36}deg,#64748b 0)`}}>
        {steps[step][0]}
      </span>
      {steps[step][1]} {faces.length>1 ? "One person at a time." : faces[0]?.hint==="closer" ? "Come a little closer." : ""}
      <button onClick={()=>end()}>Cancel</button>
    </div>}
    {done && createPortal(<div className="face-shade"><section role="dialog" aria-modal="true" aria-label="What's your name?">
      <h2>What's your name?</h2>
      <label>Name <input autoFocus maxLength={64} value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/></label>
      {!person.id && relations.map(([icon,relationship])=><button key={relationship} aria-pressed={person.relationship===relationship}
        onClick={()=>setPerson({...person,relationship})}>{icon} {relationship}</button>)}
      {message && <p role="status">{message}</p>}
      <button disabled={busy || !person.name.trim()} onClick={()=>void save()}>Remember me</button>
      <button disabled={busy} onClick={()=>end()}>Cancel</button>
    </section></div>,document.body)}
  </>;
}
