import { coreFetch } from "../app/coreFetch";
import { useState } from "react";
import { replayHeldOut } from "../camera/tracking.mjs";

type Estimate = {accuracy:number|null; falseAccept:number|null; falseReject:number|null; genuine:number; impostor:number; threshold:number; heldOutAccepts:boolean[]};
type Entry = {name:string; before:Estimate; after:Estimate};
const percent=(value:number|null)=>value===null ? "Need more views" : `${(value*100).toFixed(1)}%`;

export function Accuracy() {
  const [entries,setEntries]=useState<Entry[]>([]);
  const [status,setStatus]=useState("");
  const [failed,setFailed]=useState(false);
  const [loading,setLoading]=useState(false);
  async function load() {
    setFailed(false);
    setLoading(true);
    setStatus("Checking saved views…");
    try {
      const data=window.jaitra?.people ? await window.jaitra.people("album","accuracy")
        : await coreFetch("/api/v1/identity/accuracy").then(r=>{if (!r.ok) throw Error(); return r.json();});
      setEntries(data as Entry[]);
      setStatus((data as Entry[]).length ? "" : "No current face profiles to check.");
    } catch { setStatus(""); setFailed(true); }
    finally { setLoading(false); }
  }
  return <section aria-label="Accuracy">
    <button disabled={loading} onClick={()=>void load()}>Accuracy</button>
    {failed && <p role="alert">Accuracy check unavailable. <button onClick={()=>void load()}>Try again</button></p>}
    {status && <p role="status">{status}</p>}
    {entries.length>0 && <p>Each saved view is checked against the other enrolled views. These are estimates for this gallery.</p>}
    {entries.map(({name,before,after})=>{
      const old=replayHeldOut(before.heldOutAccepts,true);
      const current=replayHeldOut(after.heldOutAccepts,false);
      const ms=(value:number|null)=>value===null ? "–" : `${value} ms`;
      return <div key={name}>
      <strong>{name}</strong>
      <p>Verification accuracy {percent(before.accuracy)} → {percent(after.accuracy)}. Estimated false accept {percent(after.falseAccept)} and false reject {percent(after.falseReject)}.</p>
      <p>{after.genuine} held-out views · {after.impostor} views of other people · match threshold {after.threshold.toFixed(3)}</p>
      {after.genuine>0 && <p>Simulated camera interruptions · {old.flips} → {current.flips} label flips per minute · first confirmation {ms(old.firstConfirm)} → {ms(current.firstConfirm)}.</p>}
    </div>;
    })}
  </section>;
}
