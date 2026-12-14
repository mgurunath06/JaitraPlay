import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { pipeline, Quality } from './render'
import { cue, runningSound } from './sound'
import { CameraPanel } from '../camera/CameraPanel'
import { readSettings } from '../setup/settings'
import { speakMimo } from '../components/mimo'
import { Train } from './physics'
import { initialInput, Run, type Frame, type Input } from './run'
import { buildScene } from './scene'
import Replay from './Replay'
import type { Trip } from './whatif'
import './drive.css'

const lines = {
  station:'Here is our station!', summit:'We made it to the top!', tunnel:'Into the tunnel!',
  coupled:'Two helpers are here!', detached:'Goodbye, helpers!', stalled:'This hill is steep!'
}
const views = ['Cab','Chase','Side','Drone']
function defaults() {
  let runs=0
  try { runs=Number(localStorage.getItem('locopilot.runs')) } catch { /* optional */ }
  return {...initialInput,auto:runs<3,camera:1}
}

export default function Drive({train,exit,choose}:{train:Train,exit:()=>void,choose:(config:Train['config'])=>void}) {
  const [trip,arrive]=useState<Trip>()
  if(trip) return <Replay config={train.config} actual={trip} exit={exit} choose={choose}/>
  return <Journey train={train} exit={exit} arrive={arrive}/>
}

function Journey({train,exit,arrive}:{train:Train,exit:()=>void,arrive:(trip:Trip)=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const worker=useRef<Worker|null>(null)
  const [u,set]=useState(defaults)
  const current=useRef(u)
  const [f,show]=useState(()=>new Run(train.config).frame())
  const [beta,toggle]=useState(false)
  const [notice,report]=useState('')
  const lean=useRef(0)
  function change(delta:Partial<Input>) {
    const input={...current.current,...delta}
    current.current=input
    set(input)
    worker.current?.postMessage({input})
    if(delta.horn) cue('horn')
    if(delta.flag) cue('guard')
    if(delta.flag) speakMimo('Green flag! Let’s go!')
  }
  useEffect(()=>{
    const el=canvas.current!
    if(!el.getContext('webgl2')) {
      report('Driving needs WebGL 2. Please enable graphics acceleration.')
      return
    }
    const world=buildScene(train)
    const graphics=pipeline(new T.WebGLRenderer({canvas:el}),world)
    const quality=new Quality()
    const audio=runningSound(train.config.engine,train.length)
    const w=new Worker(new URL('./drive.worker.ts',import.meta.url),{type:'module'})
    worker.current=w
    w.postMessage({config:train.config,input:current.current})
    let a=new Run(train.config).frame(), b=a, last=performance.now(), lastHud=0
    let clunk=0, lastWarning=-10
    w.onmessage=({data}:MessageEvent<Frame & {trace:Trip['trace']}>)=>{
      a=b
      b=data
      if(b.warning && b.warning!==a.warning && b.seconds-lastWarning>8) {
        speakMimo(b.warning)
        lastWarning=b.seconds
      }
      audio?.update(b,current.current.brake)
      last=performance.now()
      for(const event of b.events) {
        speakMimo(lines[event])
        if(event==='coupled') clunk=window.setTimeout(()=>cue('clunk'),3000)
      }
      if(last-lastHud>90||b.record) { show(b); lastHud=last }
      if(b.record) {
        const m=b.record.metrics
        arrive({seconds:m.seconds,topKmh:m.peakKmh,neededBanker:m.stalled,completed:true,
          kWh:m.energy-m.regen,slipSeconds:m.slipSeconds,trace:data.trace})
        try {
          localStorage.setItem('locopilot.lastRun',JSON.stringify(b.record))
          localStorage.setItem('locopilot.runs',String(Number(localStorage.getItem('locopilot.runs'))+1))
        } catch { report('Run finished. Storage unavailable.') }
      }
    }
    function draw(time:number) {
      const level=quality.sample(time)
      world.update(a,b,T.MathUtils.clamp((time-last)*.03,0,1),current.current,time/1000,lean.current,level)
      graphics.draw(el.clientWidth,el.clientHeight,level)
      animation=requestAnimationFrame(draw)
    }
    let animation=requestAnimationFrame(draw)
    function key(e:KeyboardEvent) {
      const v=current.current
      const actions:Record<string,Partial<Input>>={
        g:{flag:true},h:{horn:v.horn+1},l:{light:!v.light},s:{sand:!v.sand},c:{camera:(v.camera+1)%4},
        a:{auto:!v.auto},arrowup:{auto:false,notch:Math.min(8,v.notch+1)},
        arrowdown:{auto:false,notch:Math.max(0,v.notch-1)},
        ' ':v.auto?{stop:true}:{brake:v.brake?0:1},
        b:{auto:false,brake:v.brake>=1?0:Math.min(1,v.brake+.25)}
      }
      const action=actions[e.key.toLowerCase()]
      if(action&&!e.repeat) { e.preventDefault(); change(action) }
    }
    window.addEventListener('keydown',key)
    return ()=>{
      window.removeEventListener('keydown',key)
      clearTimeout(clunk)
      w.terminate()
      worker.current=null
      cancelAnimationFrame(animation)
      audio?.close()
      graphics.dispose()
    }
  },[train,arrive])
  const grade=train.route[f.segment].grade
  const distance=Math.max(0,Math.round(train.length-f.x[0]))
  const heavy=f.weight*(.014+9.81*Math.max(grade,0))
  const profile=[0]
  train.route.forEach(s=>profile.push(profile.at(-1)!+s.length*s.grade))
  const y=(i:number)=>48-profile[i]*36/Math.max(1,...profile)
  const dial=train.config.engine==='E5'?350:200
  const progress=Math.min(1,f.x[0]/train.length)
  const start=train.ends[f.segment-1]??0
  return <section className="lp lp-drive">
    <canvas ref={canvas}/>
    <small style={{alignSelf:'flex-end',fontSize:'.55em',background:'#081e31df'}}>
      Sentinel-2 cloudless 2016 by EOX IT Services GmbH · Modified Copernicus Sentinel data · CC BY 4.0
    </small>
    <div className="lp-rush" style={{opacity:Math.min(.32,Math.max(0,(f.speed-110)/600))}}/>
    <header>
      <button onClick={exit}>← Yard</button>
      <button aria-pressed={u.auto} onClick={()=>change({auto:!u.auto})}>{u.auto?'Auto':'Levers'} · A</button>
      <strong>{f.warning||notice||(f.record?'🏁 Arrived!':!u.flag?'Wave the green flag!':distance+' m · '+train.route.at(-1)?.station)}</strong>
      <button onClick={()=>change({camera:(u.camera+1)%4})}>📷 {views[u.camera]} · C</button>
      <button aria-pressed={beta} onClick={()=>{lean.current=0; toggle(!beta)}}>Lean β</button>
    </header>
    {beta&&<aside><CameraPanel settings={readSettings()} simple onPoses={poses=>{
      const p=poses[0]
      lean.current=p?.[24]?T.MathUtils.clamp((p[23].x+p[24].x-p[11].x-p[12].x)*4,-1,1):0
    }}/></aside>}
    <div className="lp-dashboard">
      <div className="lp-speed">{Math.round(f.speed)}<small>km/h</small>
        <meter aria-label="Speed" max={dial} value={f.speed}/><small>0 – {dial}</small></div>
      <div>{f.aspect} · {train.route[f.segment].limit} km/h<br/>{grade>0?'↗':grade<0?'↘':'→'} {Math.abs(grade*100).toFixed(1)}%　{f.slip?'🟠 Slip':'🟢 Grip'}
        <div>💪 <progress aria-label="Pull against load" value={f.pull} max={Math.max(1,heavy*2)}/> 🏋️</div>
        <small>{'●'.repeat(f.x.length-1)}</small>
      </div>
      <svg viewBox="0 0 320 60" aria-label="Route profile">
        <polyline stroke="#ffd364" strokeWidth="4" fill="none" points={profile.map((_,i)=>[10+300*(train.ends[i-1]||0)/train.length,y(i)].join(',')).join(' ')}/>
        <circle fill="white" r="7" cx={10+300*progress} cy={T.MathUtils.lerp(y(f.segment),y(f.segment+1),(f.x[0]-start)/train.route[f.segment].length)}/>
      </svg>
    </div>
    <footer>
      <button aria-pressed={u.flag} onClick={()=>change({flag:true})}>🟩 Guard · G</button>
      <button onClick={()=>change({horn:u.horn+1})}>📣 Horn · H</button>
      {u.auto?<button aria-pressed={u.stop} onClick={()=>change({stop:true})}>🛑 Station stop · Space</button>:<>
        <label>⚡ {u.notch} · ↑↓<input type="range" min="0" max="8" value={u.notch} onChange={e=>change({notch:+e.target.value})}/></label>
        <label>🛑 {Math.round(u.brake*100)}% · B<input type="range" min="0" max="1" step=".05" value={u.brake} onChange={e=>change({brake:+e.target.value})}/></label>
        <button aria-pressed={u.sand} onClick={()=>change({sand:!u.sand})}>Sand · S</button>
      </>}
      <button aria-pressed={u.light} onClick={()=>change({light:!u.light})}>🔦 · L</button>
    </footer>
  </section>
}
