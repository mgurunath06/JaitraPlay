import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HoldButton } from "../states/HoldButton";
import { peopleRequest } from "../identity/people";
import { identityRequest } from "../identity/client";
import { Relationship, related, metadata, type Person } from "../identity/Relationship";
import { requestFaces, type FaceBox } from "./facePipeline";


const picks: Record<string, Person["relationship"]> = {
  Jaitra:"other", Mother:"mother", Father:"father", Grandmother:"grandmother", Grandfather:"grandfather",
  Friend:"friend",
};
const blank: Person = {id:"", name:"", relationship:"other"};
type Session = {track:number; person:Person; crops:string[]; angles:number[]; last:number; started:number; verifyAt?:number};

export function FaceNames({faces,width,height,adult,onChange,onLabel}: {
  onLabel?:(track:number,name:string)=>void;
  faces:FaceBox[]; width:number; height:number; adult:boolean; onChange?:(saved:boolean)=>void;
}) {
  const [track,setTrack] = useState<number>();
  const [person,setPerson] = useState(blank);
  const [profiles,setProfiles] = useState<Person[]>([]);
  const [mode,setMode] = useState<"edit"|"capture"|"forget"|"busy"|"idle">("idle");
  const [message,setMessage] = useState("");
  const session = useRef<Session | null>(null);
  const selected = faces.find(f=>f.id === track);
  const finish = (text="") => {
    session.current = null;
    setMode("idle");
    setTrack(undefined);
    setMessage(text);
  };
  useEffect(()=>{
    if (!message) return;
    const timer = window.setTimeout(()=>setMessage(""),5000);
    return ()=>window.clearTimeout(timer);
  },[message]);
  useEffect(()=>()=>{session.current=null;},[]);

  async function open(face:FaceBox) {
    setMessage("");
    setMode("busy");
    try {
      const list = await peopleRequest("get") as Person[];
      setProfiles(list.map(metadata));
      const saved = list.find(p=>p.id===face.personId);
      if (face.personId && !saved) return finish("Profile changed. Try again.");
      setPerson(saved ? metadata(saved) : blank);
      setTrack(face.id);
      setMode("edit");
    } catch { finish("Could not load people. Please try again."); }
  }

  async function save(action:"rename"|"forget"|"capture") {
    if (track===undefined) return;
    const name = person.name.trim();
    const existing = profiles.find(p=>p.name.toLowerCase()===name.toLowerCase());
    const main = name.toLowerCase()==="jaitra";
    const id = person.id || (main ? "jaitra" : existing?.id) || crypto.randomUUID();
    const profile = existing && !person.id ? existing : {...person,name,id};
    setMode("busy");
    try {
      if (action==="forget") {
        if (id==="jaitra") await identityRequest("delete");
        await peopleRequest("delete",id);
        if (id==="jaitra") onChange?.(false);
        onLabel?.(track,"Unknown");
        return finish("Profile removed.");
      }
      if (!name || name.toLowerCase()==="unknown" || (existing && existing.id!==id) || (main && id!=="jaitra"))
        return finish("Choose a different name and try again.");
      if (action==="rename") {
        await peopleRequest("rename",profile);
        onLabel?.(track,name);
        return finish("Name updated.");
      }
      if (!selected) return finish("I lost sight of you. Please try again.");
      const now = performance.now();
      session.current = {track,person:profile,crops:[],angles:[],last:now,started:now};
      setMode("capture");
    } catch { finish("Could not update this person. Please try again."); }
  }

  useEffect(()=>{
    const s = session.current;
    if (!s || mode!=="capture") return;
    const now = performance.now();
    if (!selected) {
      if (now-s.last>1000) finish(s.verifyAt ? "Saved. Come back to check recognition." : "I lost sight of you. Please try again.");
      return;
    }
    s.last=now;
    const crop = selected.capture ?? selected.crop;
    if (s.verifyAt!==undefined) {
      if (now>s.verifyAt+4000) return finish("Saved. Try again in brighter light.");
      if (now<s.verifyAt || !crop) return;
      setMode("busy");
      void requestFaces([crop],{verify:s.person.id}).then(response=>{
        const match = (response as {results:{personId?:string}[]}).results[0];
        finish(match.personId===s.person.id ? "Remembered!" : "Saved. Try adding more views in brighter light.");
      }).catch(()=>finish("Saved. Could not check recognition."));
      return;
    }
    if (now-s.started>18000) return finish("Try again a little closer to the camera.");
    if (!selected.steady || !crop || now-s.started<350) return;
    s.started=now;
    s.crops.push(crop);
    if(selected.angle!==undefined) s.angles.push(selected.angle);
    if (s.crops.length!==6) return;
    setMode("busy");
    void requestFaces(s.crops,{...s.person,append:true,angles:s.angles}).then(()=>{
      if (session.current!==s) return;
      if (s.person.id==="jaitra") onChange?.(true);
      onLabel?.(s.track,s.person.name);
      s.verifyAt=performance.now()+650;
      setMode("capture");
    }).catch(()=>finish("Could not save. If faces look too similar, add clearer views from more angles."));
  },[faces]);

  const active = session.current;
  const main = person.id ? person.id==="jaitra" : person.name.trim().toLowerCase()==="jaitra";
  return <>
    {faces.map(face=>{
      const style = {left:`clamp(34px, ${100*(1-(face.x+face.w/2)/width)}%, calc(100% - 34px))`,top:`clamp(18px, ${100*(face.y+face.h)/height}%, calc(100% - 18px))`};
      if (active?.track===face.id) return <span key={face.id} className="face-action" style={{...style,
        background:active.verifyAt ? "#047857" : `radial-gradient(#123 58%,transparent 60%),conic-gradient(#34d399 ${active.crops.length*60}deg,#64748b 0)`}}
        role="progressbar" aria-valuenow={active.crops.length} aria-valuemax={6}>{active.verifyAt ? active.person.name : active.crops.length+"/6"}</span>;
      if (mode!=="idle") return null;
      const props = {className:"face-action",style,children:face.personId ? face.name+" ⋯" : "+ Name"};
      return adult ? <button key={face.id} {...props} onClick={()=>void open(face)}/> :
        <HoldButton key={face.id} {...props} title="Hold for 2 seconds" onHeld={()=>void open(face)}/>;
    })}
    {(message || active) && <span className="face-message" role="status">{message || (active?.verifyAt ? "Checking…" :
      selected?.hint==="closer" ? "Come closer…" : "Look at Mimo… turn a little…")}
      {mode==="capture" && !active?.verifyAt && <button onClick={()=>finish()}>Cancel</button>}</span>}
    {(mode==="edit" || mode==="forget") && createPortal(<div className="face-shade">
      <section role="dialog" aria-modal="true" aria-label="Who is this?">
        <h2>Who is this?</h2>
        {mode==="forget" ? <><p>Forget {profiles.find(p=>p.id===person.id)?.name} on this PC?</p><button onClick={()=>void save("forget")}>Yes, forget</button></> : <>
          <label>Name <input autoFocus maxLength={64} value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/></label>
          {!person.id && Object.entries(picks).map(([name,relationship])=><button key={name} onClick={()=>setPerson(related({...blank,name},relationship))}>{name}</button>)}
          {!selected?.personId && profiles.length>0 && <label>Add more views of <select value={person.id}
            onChange={e=>setPerson(profiles.find(p=>p.id===e.target.value) ?? blank)}>
            <option value="">New person</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>}
          <Relationship person={person} change={setPerson}/>
          {!person.id && profiles.some(p=>p.name.toLowerCase()===person.name.trim().toLowerCase() || (main && p.id==="jaitra")) &&
            <p>Save adds views to this existing profile.</p>}
          {main && <p>★ Main player</p>}
          {person.id && selected?.personId ? <>
            <button onClick={()=>void save("rename")}>Rename</button>
            <button onClick={()=>void save("capture")}>Add more views</button>
            <button onClick={()=>setMode("forget")}>Forget this person</button>
          </> : <button disabled={!person.name.trim()} onClick={()=>void save("capture")}>Save</button>}
        </>}
        <button onClick={()=>finish()}>Cancel</button>
      </section>
    </div>,document.body)}
  </>;
}
