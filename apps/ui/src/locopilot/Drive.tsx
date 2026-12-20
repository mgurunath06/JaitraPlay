import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { pipeline, Quality } from './render'
import type { sceneryFiles } from './assets'
import { cue, runningSound } from './sound'
import { cameraCycle } from './cameras'
import { speakMimo } from '../components/mimo'
import { Train } from './physics'
import { initialInput, Run, type Frame, type Input } from './run'
import { buildScene } from './scene'
import Replay from './Replay'
import type { Trip } from './whatif'
import { feel, effects, speedMark } from './feel'
import { hornTargets, hornZone, type HornTarget } from './trackside'
import { defaultSky, hourAt, isNight, makePlan, weatherAt, weatherName, wiperRate, type Plan, type SkyChoice, type Weather } from './weather'
import { readSettings } from '../setup/settings'
import './drive.css'

const lines = {
  station:'Here is our station!', summit:'We made it to the top!', tunnel:'Into the tunnel!',
  coupled:'Two helpers are here!', detached:'Goodbye, helpers!', stalled:'This hill is steep!'
}
const weatherLines:Record<Weather,string>={
  sandstorm:'Sandstorm! Lights on, go slowly.',
  snow:'Snow! Take care on slippery rails.',
  rain:'Rain! Careful, the rails are slippery.',fog:'Fog is here. Lights on, go gently!',
  cloudy:'Clouds are coming.',clear:'The sky is clear again!',
}
import { Cab, Cameras, tokenCount, Tokens, VehiclePicture } from './Cab'
// Headlights belong on in the dark, in fog and in rain.
function needsLight(plan:Plan,seconds:number) {
  const {rain,fog}=weatherAt(plan,seconds)
  return isNight(hourAt(plan,seconds))||rain>.4||fog>.4
}
function defaults(plan:Plan) {
  let runs=0
  try { runs=Number(localStorage.getItem('locopilot.runs')) } catch { /* optional */ }
  return {...initialInput,auto:runs<3,camera:1,light:needsLight(plan,0)}
}

type TakeFiles=()=>ReturnType<typeof sceneryFiles>|undefined

function dashboard(train:Train,frame:Frame,plan:Plan,targets:HornTarget[],streaks=true) {
  const segment=train.route[frame.segment]
  return {
    speed:Math.round(frame.speed), distance:Math.max(0,Math.round(train.length-frame.x[0])),
    grade:segment.grade, limit:segment.limit, wipers:segment.tunnel?0:wiperRate(weatherAt(plan,frame.seconds).rain),
    night:isNight(hourAt(plan,frame.seconds)), whistle:!!hornZone(targets,frame.x[0]), streaks, tunnel:!!segment.tunnel,
    pull:tokenCount(frame.pull), load:tokenCount(frame.weight*(.014+9.81*Math.max(segment.grade,0))),
    aspect:frame.aspect, slip:frame.slip, notch:frame.notch, warning:frame.warning,
  }
}

export default function Drive({train,exit,choose,takeFiles,surface,sky=defaultSky}:{
  train:Train,exit:()=>void,choose:(config:Train['config'])=>void,takeFiles?:TakeFiles,surface?:HTMLCanvasElement|null,sky?:SkyChoice
}) {
  const [trip,arrive]=useState<Trip>()
  if(trip) return <Replay config={train.config} actual={trip} exit={exit} choose={choose}/>
  return <Journey train={train} exit={exit} arrive={arrive} takeFiles={takeFiles} surface={surface} sky={sky}/>
}

function Journey({train,exit,arrive,takeFiles,surface,sky}:{
  train:Train,exit:()=>void,arrive:(trip:Trip)=>void,takeFiles?:TakeFiles,surface?:HTMLCanvasElement|null,sky:SkyChoice
}) {
  const container=useRef<HTMLElement>(null)
  const [canvas]=useState(()=>surface??document.createElement('canvas'))
  const worker=useRef<Worker|null>(null)
  const [plan]=useState(()=>{
    const plan=makePlan(sky,{coast:train.route.some(s=>s.wet),ghat:train.route.some(s=>s.summit)})
    if(train.route[0].guideway==='Kanyakumari'&&plan.moving) plan.hour=6
    return plan
  })
  const targets=useMemo(()=>hornTargets(train),[train])
  const audio=useRef<ReturnType<typeof runningSound>>(undefined)
  const position=useRef(0)
  const praised=useRef<HornTarget>(undefined)
  const blast=useRef(0)
  const quiet=useRef(0)
  const [sounding,sound]=useState(false)
  const [cheer,pulse]=useState(0)
  const [u,set]=useState(()=>defaults(plan))
  const current=useRef(u)
  const [hud,show]=useState(()=>dashboard(train,new Run(train.config).frame(),plan,targets))
  const [notice,report]=useState('')
  const [progress,setProgress]=useState(0)
  const change=useCallback((delta:Partial<Input>)=>{
    const input={...current.current,...delta}
    current.current=input
    set(input)
    worker.current?.postMessage({input})
    if(delta.flag) cue('guard')
    if(delta.flag) speakMimo('Green flag! Let’s go!')
  },[])
  useEffect(()=>{
    const coast=(event:Event)=>change({coast:(event as CustomEvent<boolean>).detail})
    window.addEventListener('jaitra:coast',coast)
    return ()=>window.removeEventListener('jaitra:coast',coast)
  },[change])
  const camera=useCallback((value:number)=>change({camera:value}),[change])
  const views=useMemo(()=>cameraCycle(train),[train])
  const cycle=useCallback(()=>{
    const index=views.findIndex(view=>view.camera===current.current.camera)
    const next=views[index<0?1:(index+1)%views.length]
    camera(next.camera)
    speakMimo(next.line)
  },[views,camera])
  const hornDown=useCallback((pressed:number)=>{
    if(blast.current) return
    audio.current?.hornOn(pressed)
    blast.current=performance.now()
    clearTimeout(quiet.current)
    sound(true)
    change({horn:current.current.horn+1})
    const target=hornZone(targets,position.current)
    if(target&&target!==praised.current) {
      praised.current=target
      speakMimo('Good honk!')
    }
  },[change,targets])
  const hornUp=useCallback(()=>{
    if(!blast.current) return
    audio.current?.hornOff()
    quiet.current=window.setTimeout(()=>sound(false),Math.max(0,450-performance.now()+blast.current))
    blast.current=0
  },[])
  useEffect(()=>{
    const el=canvas
    if(!el.getContext('webgl2')) {
      report('Driving needs WebGL 2. Please enable graphics acceleration.')
      return
    }
    container.current!.prepend(el)
    const started=performance.now()
    performance.mark('locopilot:drive-start',{startTime:started})
    let graphics:ReturnType<typeof pipeline>|undefined
    let world:ReturnType<typeof buildScene>|undefined
    const quality=new Quality(2)
    const speaker=audio.current=runningSound(train.config.engine,train.length)
    const calm=readSettings().reducedMotion?{...effects(),blur:false,streaks:false,shake:false,fov:false}:undefined
    const ghat=train.route.some(s=>s.summit)
    const cheered=new Set<number>()
    let dim=needsLight(plan,0),night=isNight(hourAt(plan,0)),weather=weatherName(plan,0)
    const w=new Worker(new URL('./drive.worker.ts',import.meta.url),{type:'module'})
    let a=new Run(train.config).frame(), b=a, last=performance.now(), lastHud=0
    let displayed=dashboard(train,a,plan,targets)
    let clunk=0, lastWarning=-10
    let playing=false, painted=false, running=false, closed=false
    let animation=0, launchTimer=0, idle=0, nextChunk=0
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
      // Build one section beyond the forward sight line between frames.
      // showChunks still fills gaps after camera cuts or a busy main thread.
      if(playing&&!idle&&typeof window.requestIdleCallback==='function') {
        const ahead=Math.floor((b.x[0]+850-quality.level*135+100)/200)*200
        if(ahead>=nextChunk) {
          nextChunk=ahead+200
          idle=window.requestIdleCallback(()=>{
            idle=0
            graphics?.preloadChunk(ahead)
          })
        }
      }
      if(b.warning && b.warning!==a.warning && b.seconds-lastWarning>8) {
        speakMimo(b.warning)
        lastWarning=b.seconds
      }
      position.current=b.x[0]
      const segment=train.route[b.segment]
      speaker?.update(b,current.current.brake,{rain:segment.tunnel||plan.steps[0].weather==='snow'?0:weatherAt(plan,b.seconds).rain,
        echo:!!segment.tunnel||ghat&&segment.grade>.02})
      if(b.speed>.4&&a.speed<=.4) speaker?.ripple(train.cars.length)
      const mark=train.config.engine==='L0'?speedMark(Math.round(a.speed),Math.round(b.speed)):speedMark(a.speed,Math.min(150,b.speed))
      if(mark&&!cheered.has(mark)) {
        cheered.add(mark)
        pulse(mark)
        speakMimo(feel.cheers[mark])
      }
      const dark=isNight(hourAt(plan,b.seconds)),next=weatherName(plan,b.seconds),lit=needsLight(plan,b.seconds)
      if(lit!==dim) {
        dim=lit
        change({light:lit})
      }
      if(dark!==night) {
        night=dark
        speakMimo(dark?'It is getting dark, lights on!':'Good morning, sun!')
      }
      if(next!==weather) {
        weather=next
        speakMimo(weatherLines[next])
      }
      last=performance.now()
      for(const event of b.events) {
        speakMimo(lines[event])
        if(event==='coupled') clunk=window.setTimeout(()=>cue('clunk'),3000)
      }
      if(last-lastHud>=100) {
        lastHud=last
        const next=dashboard(train,b,plan,targets,(calm??quality.effects).streaks)
        if((Object.keys(next) as (keyof typeof next)[]).some(key=>next[key]!==displayed[key])) {
          displayed=next
          show(next)
        }
      }
      if(b.record) {
        const m=b.record.metrics
        arrive({seconds:m.seconds,topKmh:m.peakKmh,neededBanker:m.stalled,completed:true,
          kWh:m.energy-m.regen,slipSeconds:m.slipSeconds,boosted:feel.kidBoost>1,trace:data.trace})
        try {
          localStorage.setItem('locopilot.lastRun',JSON.stringify(b.record))
          localStorage.setItem('locopilot.runs',String(Number(localStorage.getItem('locopilot.runs'))+1))
        } catch { report('Run finished. Storage unavailable.') }
      }
    }
    function draw(time:number) {
      const level=quality.sample(time)
      world!.update(a,b,T.MathUtils.clamp((time-last)*.03,0,1),current.current,time/1000,0,level,false,calm??quality.effects)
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
        world=buildScene(train,0,true,plan)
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
    w.postMessage({config:train.config,plan,input:current.current})
    // Allow the loading card to paint without waiting on two compositor frames.
    launchTimer=window.setTimeout(()=>void launch(),32)
    function keyUp(e:KeyboardEvent) { if(e.key.toLowerCase()==='h') hornUp() }
    function key(e:KeyboardEvent) {
      if(e.key.toLowerCase()==='h'&&!e.ctrlKey&&!e.altKey&&!e.metaKey) {
        e.preventDefault()
        if(!e.repeat) hornDown(e.timeStamp)
        return
      }
      const v=current.current
      const actions:Record<string,Partial<Input>>={
        g:{flag:true},l:{light:!v.light},s:{sand:!v.sand},
        a:{auto:!v.auto},arrowup:{auto:false,notch:Math.min(8,v.notch+1)},
        arrowdown:{auto:false,notch:Math.max(0,v.notch-1)},
        ' ':v.auto?{stop:true}:{brake:v.brake?0:1},
        b:{auto:false,brake:v.brake>=1?0:Math.min(1,v.brake+.25)}
      }
      const action=actions[e.key.toLowerCase()]
      if(action&&!e.repeat) { e.preventDefault(); change(action) }
    }
    window.addEventListener('keydown',key)
    window.addEventListener('keyup',keyUp)
    window.addEventListener('blur',hornUp)
    return ()=>{
      window.removeEventListener('keydown',key)
      window.removeEventListener('keyup',keyUp)
      window.removeEventListener('blur',hornUp)
      closed=true
      clearTimeout(clunk)
      clearTimeout(quiet.current)
      blast.current=0
      clearTimeout(launchTimer)
      if(idle) window.cancelIdleCallback(idle)
      resize.disconnect()
      w.terminate()
      worker.current=null
      cancelAnimationFrame(animation)
      speaker?.close()
      audio.current=undefined
      graphics?.dispose()
      el.remove()
      if(!graphics) world?.showValley.dispose()
    }
  },[train,arrive,takeFiles,change,hornDown,hornUp,plan,targets,canvas])
  const consist=useMemo(()=>{
    const {engine,second,coaches}=train.config
    const vehicles=train.engine.cars?Array.from({length:train.engine.cars},()=>engine):
      [engine,...(second?[second]:[]),...coaches]
    return vehicles.map((id,i)=><VehiclePicture id={id} key={i}/>)
  },[train])
  const cab=u.camera===0||(u.camera>=2&&hud.tunnel)
  const signal=hud.aspect==='green'?'🟢':hud.aspect==='red'?'🔴':hud.aspect==='yellow'?'🟡':'🟡🟡'
  return <section className="lp lp-drive" ref={container}>
    <small style={{alignSelf:'flex-end',fontSize:'.55em',background:'#081e31df'}}>
      Sentinel-2 cloudless 2016 by EOX IT Services GmbH · Modified Copernicus Sentinel data · CC BY 4.0
      {train.route.at(-1)?.station==='Igatpuri' && ' · © OpenStreetMap contributors · ODbL'}
    </small>
    <div className="lp-rush" aria-hidden="true" style={{opacity:hud.streaks?Math.min(train.config.engine==='L0'?.46:.3,Math.max(0,(hud.speed-feel.streaksFrom)/260)):0}}/>
    {progress<2&&!notice&&<div className="lp-loading" role="status">
      <div className="lp-loading-platform" aria-hidden="true"><span>🚂</span></div>
      <span>{progress?'Starting the train…':'Preparing the route…'}</span>
      <progress aria-label="Route loading progress" max={2} value={progress}/>
    </div>}
    <header>
      <button onClick={exit}>← Yard</button>
      <button aria-pressed={u.auto} onClick={()=>change({auto:!u.auto})}>{u.auto?'Auto':'Levers'} · A</button>
      <strong>{hud.warning||notice||(!u.flag?'Wave the green flag!':hud.distance+' m · '+train.route.at(-1)?.station)}</strong>
      <Cameras cycle={cycle} selected={u.camera<0||u.camera>2?1:u.camera} change={camera}/>
    </header>
    <Cab maglev={train.config.engine==='L0'} visible={cab} speed={cab?hud.speed:0} notch={cab?(u.auto?hud.notch:u.notch):0} brake={cab?u.brake:0}
      wipers={cab?hud.wipers:0} night={hud.night||hud.tunnel} cheer={cheer}/>
    <div className="lp-dashboard">
      <div key={cheer} className={cheer?'lp-speed lp-cheer':'lp-speed'}>{hud.speed}<small>km/h</small></div>
      <div className="lp-hill" style={{transform:`rotate(${Math.atan(hud.grade*6)}rad)`}} aria-hidden="true">
        {consist}
      </div>
      <Tokens pull={hud.pull} load={hud.load}/>
      <div><big aria-label={hud.slip?'Slip':'Grip'}>{hud.slip?'🟠':'🟢'}</big>{hud.slip?'Slip':'Grip'}</div>
      <div><big aria-label={'Next signal '+hud.aspect}>{signal}</big>{hud.limit} km/h</div>
    </div>
    <footer>
      <button aria-pressed={u.flag} onClick={()=>change({flag:true})}>🟩 Guard · G</button>
      {u.auto?<button aria-pressed={u.stop} onClick={()=>change({stop:true})}>🛑 Station stop · Space</button>:<>
        <label>⚡ {u.notch} · ↑↓<input type="range" min="0" max="8" value={u.notch} onChange={e=>change({notch:+e.target.value})}/></label>
        <label>🛑 {Math.round(u.brake*100)}% · B<input type="range" min="0" max="1" step=".05" value={u.brake} onChange={e=>change({brake:+e.target.value})}/></label>
        {train.config.engine!=='L0'&&<button aria-pressed={u.sand} onClick={()=>change({sand:!u.sand})}>Sand · S</button>}
      </>}
      <button aria-pressed={u.light} onClick={()=>change({light:!u.light})}>🔦 · L</button>
    </footer>
    <button className="lp-horn" aria-label="Horn" aria-keyshortcuts="H" data-sounding={sounding} data-near={hud.whistle}
      onPointerDown={e=>{
        if(e.button) return
        hornDown(e.timeStamp)
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerUp={hornUp} onPointerCancel={hornUp} onLostPointerCapture={hornUp} onContextMenu={e=>e.preventDefault()}
      onClick={e=>{ if(!e.detail) { hornDown(e.timeStamp); hornUp() } }}>
      <i/><i/><i/><span aria-hidden="true">📣</span><kbd>H</kbd>
    </button>
  </section>
}
