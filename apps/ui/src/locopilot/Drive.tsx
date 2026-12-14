import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { CameraPanel } from '../camera/CameraPanel'
import { readSettings } from '../setup/settings'
import { speakMimo } from '../components/mimo'
import { Train } from './physics'
import { initialInput, Run, type Frame, type Input } from './run'
import { buildScene } from './scene'
import './drive.css'

const lines = {
  station:'Here is our station!', summit:'We made it to the top!', tunnel:'Into the tunnel!',
  coupled:'Two helpers are here!', detached:'Goodbye, helpers!', stalled:'This hill is steep!'
}
const views = ['Cab','Chase','Side','Drone']
function sound(clunk=false) {
  if (!window.AudioContext) return
  const ctx=new AudioContext(), gain=ctx.createGain(), now=ctx.currentTime
  gain.connect(ctx.destination)
  gain.gain.setValueAtTime(.001,now)
  gain.gain.linearRampToValueAtTime(.09,now+.015)
  gain.gain.exponentialRampToValueAtTime(.001,now+(clunk?.26:1.25))
  for(const pitch of clunk?[92,163]:[311,370,466]) {
    const tone=ctx.createOscillator()
    tone.type=clunk?'square':'sawtooth'
    tone.frequency.value=pitch
    tone.connect(gain)
    tone.start()
    tone.stop(now+1.3)
  }
  setTimeout(()=>void ctx.close(),1500)
}

function defaults() {
  let runs=0
  try { runs=Number(localStorage.getItem('locopilot.runs')) } catch { /* optional */ }
  return {...initialInput,auto:runs<3,camera:1}
}

export default function Drive({train,exit}:{train:Train,exit:()=>void}) {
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
    if(delta.horn) sound()
    if(delta.flag) speakMimo('Green flag! Let’s go!')
  }
  useEffect(()=>{
    const el=canvas.current!
    if(!el.getContext('webgl2',{antialias:true})) {
      report('Driving needs WebGL 2. Please enable graphics acceleration.')
      return
    }
    const renderer=new T.WebGLRenderer({canvas:el,antialias:true})
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.toneMapping=T.ACESFilmicToneMapping
    const {scene,camera,update}=buildScene(train)
    const sky=new Sky()
    sky.scale.setScalar(900)
    sky.material.uniforms.sunPosition.value.set(48,75,-32)
    sky.material.uniforms.turbidity.value=8
    const pmrem=new T.PMREMGenerator(renderer)
    const skyScene=new T.Scene()
    skyScene.add(sky)
    const env=pmrem.fromScene(skyScene,.04,.1,1500)
    scene.environment=env.texture
    scene.environmentIntensity=.55
    scene.add(sky)
    pmrem.dispose()
    const w=new Worker(new URL('./drive.worker.ts',import.meta.url),{type:'module'})
    worker.current=w
    w.postMessage({config:train.config,input:current.current})
    let a=new Run(train.config).frame(), b=a, last=performance.now(), lastHud=0
    let clunk=0
    w.onmessage=({data}:MessageEvent<Frame>)=>{
      a=b
      b=data
      last=performance.now()
      for(const event of b.events) {
        speakMimo(lines[event])
        if(event==='coupled') clunk=window.setTimeout(()=>sound(true),3000)
      }
      if(last-lastHud>90||b.record) { show(b); lastHud=last }
      if(b.record) {
        try {
          localStorage.setItem('locopilot.lastRun',JSON.stringify(b.record))
          localStorage.setItem('locopilot.runs',String(Number(localStorage.getItem('locopilot.runs'))+1))
        } catch { report('Run finished. Storage unavailable.') }
      }
    }
    function draw(time:number) {
      if(el.width!==el.clientWidth||el.height!==el.clientHeight) {
        renderer.setSize(el.clientWidth,el.clientHeight,false)
        camera.aspect=el.width/el.height
        camera.updateProjectionMatrix()
      }
      update(a,b,T.MathUtils.clamp((time-last)*.03,0,1),current.current,time/1000,lean.current)
      sky.position.copy(camera.position)
      renderer.render(scene,camera)
    }
    renderer.setAnimationLoop(draw)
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
      renderer.setAnimationLoop(null)
      scene.traverse(o=>{
        if(o instanceof T.InstancedMesh) o.dispose()
        if(o instanceof T.Mesh||o instanceof T.LineSegments) {
          o.geometry.dispose()
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
      env.dispose()
      renderer.dispose()
    }
  },[train])
  const grade=train.route[f.segment].grade
  const distance=Math.max(0,Math.round(train.length-f.x[0]))
  const heavy=f.weight*(.014+9.81*Math.max(grade,0))
  const profile=[0]
  train.route.forEach(s=>profile.push(profile.at(-1)!+s.length*s.grade))
  const y=(i:number)=>48-profile[i]*36/Math.max(1,...profile)
  const progress=Math.min(1,f.x[0]/train.length)
  const start=train.ends[f.segment-1]??0
  return <section className="lp lp-drive">
    <canvas ref={canvas}/>
    <header>
      <button onClick={exit}>← Yard</button>
      <button aria-pressed={u.auto} onClick={()=>change({auto:!u.auto})}>{u.auto?'Auto':'Levers'} · A</button>
      <strong>{notice||(f.record?'🏁 Arrived!':!u.flag?'Wave the green flag!':distance+' m · '+train.route.at(-1)?.station)}</strong>
      <button onClick={()=>change({camera:(u.camera+1)%4})}>📷 {views[u.camera]} · C</button>
      <button aria-pressed={beta} onClick={()=>{lean.current=0; toggle(!beta)}}>Lean β</button>
    </header>
    {beta&&<aside><CameraPanel settings={readSettings()} simple onPoses={poses=>{
      const p=poses[0]
      lean.current=p?.[24]?T.MathUtils.clamp((p[23].x+p[24].x-p[11].x-p[12].x)*4,-1,1):0
    }}/></aside>}
    <div className="lp-dashboard">
      <div className="lp-speed">{Math.round(f.speed)}<small>km/h</small></div>
      <div>{grade>0?'↗':grade<0?'↘':'→'} {Math.abs(grade*100).toFixed(1)}%　{f.slip?'🟠 Slip':'🟢 Grip'}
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
