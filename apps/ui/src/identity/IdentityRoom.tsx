import { useEffect, useRef, useState } from "react";
import { Family } from "./Family";
import { Backups } from "./Backups";
import { FaceAlbum } from "./FaceAlbum";
import { CameraPanel } from "../camera/CameraPanel";
import { requestFaces, type FaceBox } from "../camera/facePipeline";
import { readSettings } from "../setup/settings";
import { identityRequest } from "./client";
import { peopleRequest } from "./people";
import { Accuracy } from "./Accuracy";

const views = ["Look ahead", "Turn slightly left", "Turn slightly right", "Chin slightly up", "Chin slightly down", "Look ahead and smile"];
type Profile = "new" | "saved" | "legacy";
const hints: Record<string, string> = {
  closer: "Come a little closer to the camera.",
  centre: "Move to the middle of the picture.",
  look: "Look at the screen.",
  still: "Great — hold still…",
};

export function IdentityRoom({ open, paused, adult = true, onClose }: {
  adult?: boolean; open: boolean; paused: boolean; quiet: boolean; onClose: () => void;
}) {
  return open && !paused ? <Remember adult={adult} onClose={onClose} /> : null;
}

function Remember({adult,onClose}: {adult:boolean; onClose: () => void}) {
  const [legacyNames, setLegacyNames] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState("");
  const [retryLoad, setRetryLoad] = useState(0);
  const [retryAction, setRetryAction] = useState<"save" | "forget">();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [hint, setHint] = useState("");
  const angles = useRef<number[]>([]);
  const samples = useRef<string[]>([]);
  const verify = useRef<{id:number;after:number} | null>(null);
  const seen = useRef(0);
  const track = useRef(0);
  const next = useRef(0);
  const hold = useRef<number | undefined>(undefined);
  const cancelHold = () => window.clearTimeout(hold.current);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([peopleRequest("get", undefined, signal), identityRequest("get", undefined, signal)]).then(([people, legacy]) => {
      if (signal.aborted) return;
      const profiles = people as {id:string; model:string; name:string; recognition?:string}[];
      const child = profiles.find(p => p.id === "jaitra");
      setLegacyNames(profiles.filter(p => p.id !== "jaitra" && p.recognition === "needsViews").map(p => p.name));
      const saved = child?.recognition ? child.recognition !== "needsViews" : child?.model === "buffalo_l-w600k-r50";
      setProfile(saved ? "saved" : child || legacy ? "legacy" : "new");
    }).catch(() => {
      if (!signal.aborted) setError("Could not load profiles.");
      controller.abort();
    });
    return () => { controller.abort(); window.clearTimeout(hold.current); };
  }, [retryLoad]);

  function reset() {
    setError("");
    setRetryAction(undefined);
    verify.current = null;
    track.current = 0;
    samples.current = [];
    angles.current = [];
    setCount(null);
  }
  function begin() {
    reset();
    setError("");
    setConfirm(false);
    next.current = performance.now()+800;
    setCount(0);
  }
  function startHold() {
    cancelHold();
    hold.current = window.setTimeout(begin, 2000);
  }
  function collect(faces: FaceBox[]) {
    if (verify.current && performance.now()>=verify.current.after) {
      const live = faces.find(f=>f.id===verify.current?.id);
      const probe = live?.capture ?? live?.crop;
      if (probe) {
        verify.current = null;
        void requestFaces([probe],{verify:"jaitra"}).catch(()=>setError("Saved. Could not check recognition."));
      } else if (performance.now()>verify.current.after+2000) verify.current = null;
    }
    if (count === null || samples.current.length >= views.length) return;
    // Enroll the largest (nearest) face; others in the picture are ignored.
    const face = track.current ? faces.find(f=>f.id===track.current) : faces.reduce<FaceBox | undefined>((best, f) => !best || f.w > best.w ? f : best, undefined);
    if (face) seen.current = performance.now();
    else if (track.current && performance.now()-seen.current>1000) {
      reset();
      setError("I lost sight of you. Please try again.");
      return;
    }
    setHint(face ? face.hint ?? "" : "nobody");
    const crop = face?.capture ?? face?.crop;
    if (!face || !face.steady || !crop || performance.now() < next.current) return;
    track.current = face.id;
    samples.current.push(crop);
    if(face.angle!==undefined) angles.current.push(face.angle);
    setCount(samples.current.length);
    next.current = performance.now()+400;
  }
  async function save() {
    setBusy(true);
    setError("");
    setRetryAction(undefined);
    try {
      await requestFaces(samples.current, angles.current.length?{id:"jaitra",name:"Jaitra",angles:angles.current}:true);
      setProfile("saved");
      const id = track.current;
      reset();
      verify.current = {id,after:performance.now()+650};
      setError("");
    } catch { setError("Could not save the captured views."); setRetryAction("save"); }
    finally { setBusy(false); }
  }
  async function forget() {
    setBusy(true);
    setError("");
    setRetryAction(undefined);
    try {
      await identityRequest("delete");
      await peopleRequest("delete", "jaitra");
      setProfile("new");
      setConfirm(false);
      setError("");
    } catch { setError("Could not remove all profiles."); setRetryAction("forget"); }
    finally { setBusy(false); }
  }

  return <section className="identity-room identity-open" aria-label="Jaitra recognition">
    <header><h2>Remember people</h2><button onClick={onClose}>Close</button></header>
    {adult && count === null && <Family onChild={saved=>setProfile(saved?"saved":"new")}/>}
    {!profile && !error && <p role="status">Loading profiles…</p>}
    {error && <div role="alert">{error}{" "}
      <button disabled={busy} onClick={() => {
        if (retryAction === "save") void save();
        else if (retryAction === "forget") void forget();
        else { setError(""); setRetryLoad(attempt => attempt + 1); }
      }}>Try again</button>
    </div>}
    {profile && <>
      <CameraPanel settings={readSettings()} identity adult={adult} naming={count===null} teach={count===null} onProfile={saved=>setProfile(saved?"saved":"new")} onFaces={collect} onStop={reset} />
      {count === null ? <>
        <p>{profile==="saved" ? "I know Jaitra ✅" : "Still learning Jaitra's face 🙂"}</p>
        {adult && <details><summary>Advanced</summary>
        {adult && legacyNames.length > 0 && <p>{legacyNames.join(", ")} — Please add a few views again.</p>}
        {profile === "legacy" && <p>Jaitra was saved with the older face model. Please add a few views again.</p>}
        {profile !== "saved" ? <button onClick={begin}>Enroll Jaitra</button> : <>
          <p>Grown-ups can hold Enroll again for 2 seconds to add fresh views and keep the original anchors.</p>
          <button onPointerDown={startHold} onPointerUp={cancelHold} onPointerLeave={cancelHold}
            onPointerCancel={cancelHold} onBlur={cancelHold}
            onKeyDown={e => { if (!e.repeat && ["Enter", " "].includes(e.key)) startHold(); }}
            onKeyUp={cancelHold} disabled={busy || confirm}>Enroll again</button>
          {!confirm ? <button onClick={() => setConfirm(true)}>Forget Jaitra</button> :
            <div>Remove Jaitra’s profile from this device?
              <button disabled={busy} onClick={() => void forget()}>Yes, delete profile</button>
              <button disabled={busy} onClick={() => { setConfirm(false); setError(""); setRetryAction(undefined); }}>Keep profile</button>
            </div>}
        </>}
        <Accuracy key={profile}/><FaceAlbum key={profile}/><Backups/>
        </details>}
      </> : <>
        <div role="progressbar" aria-label="Views captured" aria-valuenow={count} aria-valuemax={views.length}
          style={{display:"inline-grid",placeItems:"center",width:64,height:64,borderRadius:"50%",
            background:`radial-gradient(white 56%, transparent 58%), conic-gradient(#047857 ${count*60}deg, #dbeafe 0)`}}>
          {count}/{views.length}
        </div>
        {count < views.length ? <p role="status">{views[count]}. {hint === "nobody" ? "I can't see a face yet." : hints[hint] ?? "Sit close to the camera and hold still."}</p> :
          <button disabled={busy} onClick={() => void save()}>Save Jaitra for future sessions</button>}
        <button disabled={busy} onClick={reset}>Cancel enrollment</button>
      </>}
      <p>During play, learning saves small face photos and recognition data on this PC. No video is saved.</p>
    </>}
  </section>;
}
