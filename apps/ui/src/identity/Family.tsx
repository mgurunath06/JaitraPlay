import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HoldButton } from "../states/HoldButton";
import { identityRequest } from "./client";
import { peopleRequest } from "./people";
import { speakMimo } from "../components/mimo";
import { description, greeting, related, blank, metadata, Relationship, type Person } from "./Relationship";

type Card=Person & {thumbnail?:string;count?:number;angles?:number[]};
type Group={key:string;label?:[string,string];suggestion:string;faces:{file:number;id:string;photo:string}[]};
type Scan={token:string;done:number;total:number;running:boolean;error:string;groups:Group[];skips:string[];previews?:Record<number,string>};
const photo=(s:string)=>"data:image/jpeg;base64,"+s;
async function family(payload:object) {
  if(!window.jaitra?.people) throw Error("Open the desktop app to choose photos.");
  return await window.jaitra.people("family",payload) as Scan|null;
}

export function Family({onChild}:{onChild:(saved:boolean)=>void}) {
  const [open,setOpen]=useState(false);
  const [cards,setCards]=useState<Card[]>([]);
  const [person,setPerson]=useState<Person>();
  const [scan,setScan]=useState<Scan>();
  const [error,setError]=useState("");
  const [retry,setRetry]=useState<{run:()=>Promise<unknown>}>();
  const [busy,setBusy]=useState(false);
  const [target,setTarget]=useState("");
  const token=useRef("");
  const revision=useRef(0);
  const refresh=async()=>setCards(await peopleRequest("get") as Card[]);
  async function run(fn:()=>Promise<unknown>, retryFn:()=>Promise<unknown> = refresh) {
    setBusy(true);
    setError("");
    setRetry(undefined);
    try {await fn();}
    catch {setError("Could not access people.");setRetry({run:retryFn});}
    finally {setBusy(false);}
  }
  async function command(action:string,params:object={}) {
    const request=++revision.current;
    const data=await family({action,token:token.current,...params});
    if(!data) return;
    if(request!==revision.current) {
      if(action==="preview" && data.token) await family({action:"cancel",token:data.token});
      return;
    }
    if(data.error && !data.token) {
      setError(data.error);
      return false;
    }
    token.current=data.token||"";
    setScan(data.token?data:undefined);
    if(["save","combine","finish","cancel"].includes(action)) {
      await refresh();
      if(action!=="save") setPerson(undefined);
    }
    if(action==="save" && "person" in params && (params.person as Person).id==="jaitra") onChild(true);
    return true;
  }
  useEffect(()=>{
    if(!scan?.running || busy) return;
    const timer=setTimeout(()=>void command("status").catch(()=>{
      setError("Could not check the photo scan.");
      setRetry({run:()=>command("status")});
    }),600);
    return ()=>clearTimeout(timer);
  },[scan,busy]);
  useEffect(()=>()=>{revision.current++;if(token.current) void family({action:"cancel",token:token.current}).catch(()=>{});},[]);
  const pick=(mode:string)=>void run(()=>command("preview",{mode}));
  const group=scan?.groups[0];
  const named=scan?.groups.filter(g=>g.label && new Set(g.faces.map(f=>f.file)).size===g.faces.length)??[];
  async function importNamed() {
    for(const g of named) {
      const [name,relationship]=g.label!;
      const existing=cards.find(p=>p.name.toLowerCase()===name.toLowerCase());
      const person=existing?metadata(existing):{name,relationship,id:name.toLowerCase()==="jaitra"?"jaitra":crypto.randomUUID()};
      if(!await command("save",{ids:[g.key,...g.faces.map(f=>f.id)],person})) break;
    }
  }
  return <>
    <button onClick={()=>{setOpen(true);setPerson(blank);void run(refresh);}}>Add from photos</button>
    <button onClick={()=>{setOpen(true);setPerson(undefined);void run(refresh);}}>People list</button>
    {open && createPortal(<div className="face-shade"><section role="dialog" aria-label="Family" style={{width:"min(850px,95vw)"}}>
      <header style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <h2>{scan?"Review photos":person?.id?person.name:person?"Add person":"People list"}</h2>
        <button disabled={busy} onClick={()=>{if(scan) void run(()=>command("cancel"));else setOpen(false);}}>{scan?"Cancel":"Close"}</button>
      </header>
      {error && <p role="alert">{error} {retry && <button onClick={()=>void run(retry.run,retry.run)}>Try again</button>}</p>}
      <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
      {scan ? <>
        <p>{scan.done} / {scan.total} photos · Only confirmed faces are saved on this PC.</p>
        {scan.error && <p role="alert">{scan.error}</p>}
        {scan.running?<><progress value={scan.done} max={scan.total}/><button onClick={()=>void run(()=>command("pause"))}>Pause</button></>:
          scan.done<scan.total?<button onClick={()=>void run(()=>command("start"))}>{scan.done?"Resume":"Start scan"}</button>:
          <>
            {named.length>1 && <details><summary>Review {named.length} named folders together</summary>
              {named.map(g=><p key={g.key}><img width={54} src={photo(g.faces[0].photo)} alt=""/> {g.key} - {g.faces.length} photos</p>)}
              <button onClick={()=>void run(importNamed)}>Confirm all listed folders</button>
            </details>}
            {group && <Review key={group.key+"-"+group.faces.length} group={group} groups={scan.groups} cards={cards}
              initial={person} send={(action,params)=>void run(()=>command(action,params))}/>}
            {!scan.total && <p>No supported photos here.</p>}
            <button onClick={()=>void run(()=>command("finish"))}>Finish · discard remaining faces</button>
          </>}
        {scan.skips.length>0 && <details open><summary>Skipped photos</summary>
          {scan.skips.map((s,i)=><p key={i}>{scan.previews?.[i] && <img src={photo(scan.previews[i])} alt=""/>}{s.endsWith("small")?"🔍":"🌫️"} {s}</p>)}</details>}
      </>:person ? <>
        <button onClick={()=>pick("files")}>{person.id?"Add photos":"From photos"}</button>
        {!person.id && <>
          <button onClick={()=>pick("layout")}>Import People folders · Name (relation)</button>
          <button onClick={()=>pick("old")}>Find people in my old photos</button>
          <p>For live setup, close this panel and tap + Name on each face.</p>
        </>}
        {person.id && <>
          <label>Rename <input value={person.name} maxLength={64} onChange={e=>setPerson({...person,name:e.target.value})}/></label>
          <Relationship person={person} change={setPerson}/>
          <button disabled={!person.name.trim()} onClick={()=>void run(async()=>{
            await peopleRequest("rename",metadata(person));await refresh();setPerson(undefined);
          })}>Save changes</button>
          {person.id!=="jaitra" && <label>Merge with… <select value={target} onChange={e=>setTarget(e.target.value)}>
            <option value="">Keep profile…</option>{cards.filter(p=>p.id!==person.id).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
          </select><button disabled={!target} onClick={()=>void run(()=>command("combine",{ids:[person.id],target}))}>Confirm merge</button></label>}
          <HoldButton onHeld={()=>void run(async()=>{
            if(person.id==="jaitra") await identityRequest("delete");
            await peopleRequest("delete",person.id);
            if(person.id==="jaitra") onChild(false);
            await refresh();setPerson(undefined);
          })}>Forget · hold 2 seconds</HoldButton>
        </>}
        <button onClick={()=>setPerson(undefined)}>People list</button>
      </>:<>
        {cards.map(p=><article key={p.id} style={{borderBottom:"1px solid #bdd1dc",paddingBlock:12}}>
          {p.thumbnail?<img width={74} style={{borderRadius:20,verticalAlign:"middle"}} src={photo(p.thumbnail)} alt=""/>:"👤"}
          <strong> {p.name}</strong> · {p.id==="jaitra"?"★ Main player":description(p)}
          {p.id!=="jaitra" && <button onClick={()=>speakMimo(greeting(p))}>Preview greeting</button>}
          <p>{p.count??0} views · Angles {p.angles?.length?p.angles.map(a=>["far left","left","front","right","far right"][a+2]).join(", "):"not recorded"}</p>
          <button onClick={()=>{setTarget("");setPerson(metadata(p));}}>Rename · Change relation · Merge · Forget</button>
          <button onClick={()=>{setPerson(metadata(p));setTarget("");pick("files");}}>Add photos</button>
        </article>)}
        <button onClick={()=>setPerson(blank)}>Add person</button>
      </>}
      </fieldset>
    </section></div>,document.body)}
  </>;
}

function Review({group,groups,cards,initial,send}:{group:Group;groups:Group[];cards:Card[];initial?:Person;send:(action:string,params:object)=>void}) {
  const byId=(id:string)=>cards.find(p=>p.id===id);
  const suggestion=byId(group.suggestion);
  const [name,relationship]=group.label??["","other"];
  const [person,setPerson]=useState<Person>(()=>initial?.id?initial:
    cards.find(p=>p.name.toLowerCase()===name.toLowerCase())??(group.label?related({...blank,name},relationship):suggestion??blank));
  const [selected,setSelected]=useState(()=>{
    const counts=new Map<number,number>();
    for(const f of group.faces) counts.set(f.file,(counts.get(f.file)??0)+1);
    return group.faces.filter(f=>counts.get(f.file)===1).map(f=>f.id);
  });
  const [target,setTarget]=useState("");
  const ids=[group.key,...selected];
  return <>
    <h3>Who is this? · {groups.length} groups left</h3>
    {suggestion && <p>Looks like {suggestion.name} · {new Set(group.faces.map(f=>f.file)).size} photos. Is that right?</p>}
    <p>Tap to select one face per photo. Only checked faces will be added.</p>
    <button onClick={()=>setSelected([])}>Clear selection</button>
    <button onClick={()=>setSelected(group.faces.map(f=>f.id))}>Select all</button>
    <div style={{maxHeight:"32vh",overflow:"auto"}}>
      {group.faces.map(f=><button key={f.id} aria-pressed={selected.includes(f.id)}
        style={{background:selected.includes(f.id)?"#95ecc8":"#eef2f6"}}
        onClick={()=>setSelected(selected.includes(f.id)?selected.filter(x=>x!==f.id):[...selected,f.id])}>
        <img width={88} src={photo(f.photo)} alt=""/><br/>{selected.includes(f.id)?"✓ ":""}#{f.file+1}
      </button>)}
    </div>
    <label>Saved person <select value={person.id} onChange={e=>setPerson(byId(e.target.value)??blank)}>
      <option value="">New person</option>{cards.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    {!person.id && <>
      <label>Name <input maxLength={64} value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/></label>
      <Relationship person={person} change={setPerson}/>
    </>}
    <button disabled={!selected.length||!person.name.trim()} onClick={()=>send("save",{ids,person:{...metadata(person),name:person.name.trim(),
      id:person.id||(person.name.trim().toLowerCase()==="jaitra"?"jaitra":crypto.randomUUID())}})}>Confirm {selected.length} {selected.length===1?"face":"faces"}</button>
    <button onClick={()=>send("skip",{ids})}>Skip / don’t remember</button>
    {group.faces.length>1 && <button onClick={()=>send("split",{ids})}>Not one person · split checked faces</button>}
    {groups.length>1 && <details><summary>Same as…</summary>
      {groups.slice(1).map(g=><button key={g.key} aria-pressed={target===g.key} onClick={()=>setTarget(g.key)}>
        <img width={64} src={photo(g.faces[0].photo)} alt=""/> {target===g.key?"✓":""} {g.faces.length}
      </button>)}
      <button disabled={!target} onClick={()=>send("merge",{ids,target})}>Merge groups</button>
    </details>}
  </>;
}
