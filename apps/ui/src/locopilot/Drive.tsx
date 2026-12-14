import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { pipeline, Quality } from './render'
import type { sceneryFiles } from './assets'
import { cue, runningSound } from './sound'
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
import { Cab, Cameras, tokenCount, Tokens, VehiclePicture } from './Cab'
function defaults() {
  let runs=0
  try { runs=Number(localStorage.getItem('locopilot.runs')) } catch { /* optional */ }
  return {...initialInput,auto:runs<3,camera:1}
}

type TakeFiles=()=>ReturnType<typeof sceneryFiles>|undefined

function dashboard(train:Train,frame:Frame) {
  const segment=train.route[frame.segment]
  return {
    speed:Math.round(frame.speed), distance:Math.max(0,Math.round(train.length-frame.x[0])),
    grade:segment.grade, limit:segment.limit, wet:!!segment.wet, tunnel:!!segment.tunnel,
    pull:tokenCount(frame.pull), load:tokenCount(frame.weight*(.014+9.81*Math.max(segment.grade,0))),
    aspect:frame.aspect, slip:frame.slip, notch:frame.notch, warning:frame.warning,
  }
}

export default function Drive({train,exit,choose,takeFiles}:{
  train:Train,exit:()=>void,choose:(config:Train['config'])=>void,takeFiles?:TakeFiles
}) {
  const [trip,arrive]=useState<Trip>()
  if(trip) return <Replay config={train.config} actual={trip} exit={exit} choose={choose}/>
  return <Journey train={train} exit={exit} arrive={arrive} takeFiles={takeFiles}/>
}

function Journey({train,exit,arrive,takeFiles}:{train:Train,exit:()=>void,arrive:(trip:Trip)=>void,takeFiles?:TakeFiles}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const worker=useRef<Worker|null>(null)
  const [u,set]=useState(defaults)
  const current=useRef(u)
  const [hud,show]=useState(()=>dashboard(train,new Run(train.config).frame()))
  const [notice,report]=useState('')
  const [progress,setProgress]=useState(0)
  const change=useCallback((delta:Partial<Input>)=>{
    const input={...current.current,...delta}
    current.current=input
    set(input)
    worker.current?.postMessage({input})
    if(delta.horn) cue('horn')
    if(delta.flag) cue('guard')
    if(delta.flag) speakMimo('Green flag! Let’s go!')
  },[])
  const camera=useCallback((value:number)=>change({camera:value}),[change])
  const horn=useCallback(()=>change({horn:current.current.horn+1}),[change])
  useEffect(()=>{
    const el=canvas.current!
    if(!el.getContext('webgl2')) {
      report('Driving needs WebGL 2. Please enable graphics acceleration.')
      return
    }
    const started=performance.now()
    performance.mark('locopilot:drive-start',{startTime:started})
    let graphics:ReturnType<typeof pipeline>|undefined
    let world:ReturnType<typeof buildScene>|undefined
    const quality=new Quality(2)
    const audio=runningSound(train.config.engine,train.length)
    const w=new Worker(new URL('./drive.worker.ts',import.meta.url),{type:'module'})
    let a=new Run(train.config).frame(), b=a, last=performance.now(), lastHud=0
    let displayed=dashboard(train,a)
    let clunk=0, lastWarning=-10
    let playing=false, painted=false, running=false, closed=false
    let animation=0, launchTimer=0
    function ready() {
      if(!painted||!running||playing) return
      playing=true
      performance.measure('locopilot:drive-ready',{start:started,end:performance.now()})
      setProgress(2)
    }
    let width=el.clientWidth,height=el.clientHeight
    const resize=new ResizeObserver(([entry])=>{
      width=Math.round(entry.contentRect.width)
      height=Math.round(entry.contentRect.height)
    })
    resize.observe(el)
    w.onerror=()=>report('Could not start the train. Please return to the yard.')
    w.onmessage=({data}:MessageEvent<Frame & {trace:Trip['trace']}>)=>{
      if(!running) {
        running=true
        performance.mark('locopilot:physics-first')
        ready()
      }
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
      if(last-lastHud>=100) {
        lastHud=last
        const next=dashboard(train,b)
        if((Object.keys(next) as (keyof typeof next)[]).some(key=>next[key]!==displayed[key])) {
          displayed=next
          show(next)
        }
      }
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
      world!.update(a,b,T.MathUtils.clamp((time-last)*.03,0,1),current.current,time/1000,0,level)
      if(graphics!.draw(width,height,level,time)&&!painted) {
        painted=true
        performance.mark('locopilot:first-frame')
        graphics!.useEnvironment()
        if(!running) setProgress(1)
        ready()
      }
      animation=requestAnimationFrame(draw)
    }
    async function launch() {
      try {
        world=buildScene(train,0,true)
        const startTime=performance.now()/1000
        world.showChunks(b.x[0],quality.level,2)
        world.showValley(world.camera.position)
        performance.mark('locopilot:initial-chunks')
        graphics=pipeline(new T.WebGLRenderer({canvas:el}),world,takeFiles?.())
        performance.mark('locopilot:pipeline-ready')
        await graphics.warm(camera=>world!.update(b,b,0,{...current.current,camera},startTime,0,quality.level,true))
        if(!closed) draw(performance.now())
      } catch(error) {
        if(!closed) {
          console.warn('Loco Pilot renderer could not start',error)
          report('Could not prepare the route. Please return to the yard.')
        }
      }
    }
    worker.current=w
    w.postMessage({config:train.config,input:current.current})
    // Allow the loading card to paint without waiting on two compositor frames.
    launchTimer=window.setTimeout(()=>void launch(),32)
    function key(e:KeyboardEvent) {
      const v=current.current
      const actions:Record<string,Partial<Input>>={
        g:{flag:true},h:{horn:v.horn+1},l:{light:!v.light},s:{sand:!v.sand},c:{camera:(v.camera+1)%8},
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
      closed=true
      clearTimeout(clunk)
      clearTimeout(launchTimer)
      resize.disconnect()
      w.terminate()
      worker.current=null
      cancelAnimationFrame(animation)
      audio?.close()
      graphics?.dispose()
      if(!graphics) world?.showValley.dispose()
    }
  },[train,arrive,takeFiles,change])
  const consist=useMemo(()=>{
    const {engine,second,coaches}=train.config
    const vehicles=train.engine.cars?Array.from({length:train.engine.cars},()=>engine):
      [engine,...(second?[second]:[]),...coaches]
    return vehicles.map((id,i)=><VehiclePicture id={id} key={i}/>)
  },[train])
  const cab=u.camera===0||hud.tunnel
  const signal=hud.aspect==='green'?'🟢':hud.aspect==='red'?'🔴':hud.aspect==='yellow'?'🟡':'🟡🟡'
  return <section className="lp lp-drive">
    <canvas ref={canvas}/>
    <small style={{alignSelf:'flex-end',fontSize:'.55em',background:'#081e31df'}}>
      Sentinel-2 cloudless 2016 by EOX IT Services GmbH · Modified Copernicus Sentinel data · CC BY 4.0
      {train.route.at(-1)?.station==='Igatpuri' && ' · © OpenStreetMap contributors · ODbL'}
    </small>
    <div className="lp-rush" aria-hidden="true" style={{opacity:Math.min(.32,Math.max(0,(hud.speed-110)/600))}}/>
    {progress<2&&!notice&&<div className="lp-loading" role="status">
      <div className="lp-loading-platform" aria-hidden="true"><span>🚂</span></div>
      <span>{progress?'Starting the train…':'Preparing the route…'}</span>
      <progress aria-label="Route loading progress" max={2} value={progress}/>
    </div>}
    <header>
      <button onClick={exit}>← Yard</button>
      <button aria-pressed={u.auto} onClick={()=>change({auto:!u.auto})}>{u.auto?'Auto':'Levers'} · A</button>
      <strong>{hud.warning||notice||(!u.flag?'Wave the green flag!':hud.distance+' m · '+train.route.at(-1)?.station)}</strong>
      <Cameras selected={u.camera>2?1:u.camera} change={camera}/>
    </header>
    <Cab visible={cab} speed={cab?hud.speed:0} notch={cab?(u.auto?hud.notch:u.notch):0} brake={cab?u.brake:0}
      wet={cab&&hud.wet} horn={horn}/>
    <div className="lp-dashboard">
      <div className="lp-speed">{hud.speed}<small>km/h</small></div>
      <div className="lp-hill" style={{transform:`rotate(${Math.atan(hud.grade*6)}rad)`}} aria-hidden="true">
        {consist}
      </div>
      <Tokens pull={hud.pull} load={hud.load}/>
      <div><big aria-label={hud.slip?'Slip':'Grip'}>{hud.slip?'🟠':'🟢'}</big>{hud.slip?'Slip':'Grip'}</div>
      <div><big aria-label={'Next signal '+hud.aspect}>{signal}</big>{hud.limit} km/h</div>
    </div>
    <footer>
      <button aria-pressed={u.flag} onClick={()=>change({flag:true})}>🟩 Guard · G</button>
      <button onClick={horn}>📣 Horn · H</button>
      {u.auto?<button aria-pressed={u.stop} onClick={()=>change({stop:true})}>🛑 Station stop · Space</button>:<>
        <label>⚡ {u.notch} · ↑↓<input type="range" min="0" max="8" value={u.notch} onChange={e=>change({notch:+e.target.value})}/></label>
        <label>🛑 {Math.round(u.brake*100)}% · B<input type="range" min="0" max="1" step=".05" value={u.brake} onChange={e=>change({brake:+e.target.value})}/></label>
        <button aria-pressed={u.sand} onClick={()=>change({sand:!u.sand})}>Sand · S</button>
      </>}
      <button aria-pressed={u.light} onClick={()=>change({light:!u.light})}>🔦 · L</button>
    </footer>
  </section>
}
