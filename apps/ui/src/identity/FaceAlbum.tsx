import { coreFetch } from "../app/coreFetch";
import { useState } from "react";
import { peopleRequest } from "./people";

type Person = {id:string; name:string; model:string; recognition?:string};
type View = {id:string; key:[number,number,string,number,string]; photo?:string; trusted:boolean};
type Album = {enabled:boolean; paused:boolean; views:View[]};
const angles = ["Left side","Left","Front","Right","Right side"];
const faces = {neutral:"😐 Neutral",smile:"😄 Smile",open:"😮 Open mouth",squint:"😆 Squint",frown:"☹️ Frown",puff:"😛 Puff or tongue"};

export function FaceAlbum() {
  const [people,setPeople]=useState<Person[]>([]);
  const [person,setPerson]=useState<Person>();
  const [data,setData]=useState<Album>();
  const [selected,select]=useState("");
  const [busy,setBusy]=useState(false);
  const [retry,setRetry]=useState<{action:string; target?:Person}>();
  async function run(action:string, target=person) {
    setBusy(true);
    setRetry(undefined);
    try {
      if (!target) {
        const list=await peopleRequest("get") as Person[];
        setPeople(list.filter(p=>p.recognition ? p.recognition === "ready" : p.model==="buffalo_l-w600k-r50"));
        return;
      }
      const path=target.id+"/album/"+action;
      let result;
      if (window.jaitra?.people) result=await window.jaitra.people("album",path);
      else if (import.meta.env.DEV) {
        const response=await coreFetch("/api/v1/identity/people/"+path,{method:"POST",redirect:"error"});
        if (!response.ok) throw Error();
        result=await response.json();
      } else throw Error();
      setPerson(target);
      setData(result as Album);
      select("");
    } catch { setRetry({action,target}); }
    finally { setBusy(false); }
  }
  return <fieldset disabled={busy}>
    <legend>Face album</legend>
    {!person && <button onClick={()=>void run("get")}>Choose a person</button>}
    {!person && people.map(p=><button key={p.id} onClick={()=>void run("get",p)}>{p.name}</button>)}
    {retry && <p role="alert">Could not access the album. <button onClick={()=>void run(retry.action,retry.target)}>Try again</button></p>}
    {person && data && <>
      <header><h3>{person.name} · Face album</h3><button onClick={()=>{setData(undefined);setPerson(undefined);}}>Back</button></header>
      <label><input type="checkbox" checked={data.enabled} onChange={()=>void run("toggle")}/> Keep learning</label>{" "}
      <label><input type="checkbox" checked={data.paused} onChange={()=>void run("pause")}/> Pause for today</label>
      <p>Enrollment stays. Deleting photos keeps recognition working. Switch learning off to prevent new photos.</p>
      {Object.entries({undo:"Undo today's learning",reset:"Reset to enrollment only",photos:"Delete all photos"}).map(([action,label])=>
        <button key={action} onClick={()=>{if(action==="undo" || window.confirm(label+"?")) void run(action);}}>{label}</button>)}
      <p>Coverage · Open circles need more views</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",textAlign:"center"}}>
        {angles.map((angle,i)=>{
          const count=data.views.filter(v=>v.key[0]===i-2).length;
          return <div key={angle}>{["⟸","↖","↑","↗","⟹"][i]}<br/>{angle}<br/>{"●".repeat(Math.min(3,count))}{"○".repeat(Math.max(0,3-count))}</div>;
        })}
      </div>
      <div style={{display:"flex",flexWrap:"wrap",gap:12,marginTop:14}}>
        {Object.entries(faces).map(([expression,label])=>{
          const count=data.views.filter(v=>v.key[2]===expression).length;
          return <span key={expression}>{label} {"?".repeat(Math.min(3,count))}{"?".repeat(Math.max(0,3-count))}</span>;
        })}
      </div>
      {angles.flatMap((angle,i)=>Object.entries(faces).map(([expression,label])=>{
        const group=data.views.filter(v=>v.key[0]===i-2 && v.key[2]===expression);
        return group.length>0 && <section key={angle+expression}>
          <h4>{angle} · {label}</h4>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))"}}>
            {group.map(v=><div key={v.id}><button aria-pressed={selected===v.id} onClick={()=>select(v.id)}>
              {v.photo ? <img width={96} height={96} loading="lazy" alt={angle} src={"data:image/jpeg;base64,"+v.photo}/> : "No photo"}
              <br/>{v.trusted?"Trusted":"Pending"}</button>
              {selected===v.id && <button onClick={()=>void run("remove-"+v.id)}>Not {person.name}</button>}</div>)}
          </div>
        </section>;
      }))}
    </>}
  </fieldset>;
}
