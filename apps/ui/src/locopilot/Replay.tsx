import { completeRound } from "../states/island"
import { useEffect, useRef, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { whatIf } from './client'
import { type Config } from './data'
import { atTime } from './trace'
import type { Trip } from './whatif'
import * as T from 'three'
import { Train } from './physics'
import { fleet } from './stock'
import { buildScene, grain } from './scene'
import { disposeScene } from './render'
import { Depot } from './Depot'
import './replay.css'

type Comparison = Awaited<ReturnType<typeof whatIf>>
type Props = { config: Config, actual: Trip, exit: () => void, choose: (c: Config) => void }

const colors=['#ffca56','#70eaff','#ff9bc6','#91ff99','#c4acff']

function Ghosts({data,seconds,duration}:{data:Comparison,seconds:number,duration:number}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const draw=useRef<(time:number)=>void>(undefined)
  useEffect(()=>{
    const el=canvas.current!
    if(!window.WebGL2RenderingContext||!el.getContext('webgl2')) return
    const renderer=new T.WebGLRenderer({canvas:el})
    const trains=data.results.map(r=>new Train(r.config))
    const world=buildScene(trains[0],trains.length,!!trains[0].route[0].guideway)
    const {scene,camera,at}=world
    const sun=new T.DirectionalLight(0xffeccc,2.4)
    sun.position.set(25,60,-15)
    scene.add(sun)
    const models=trains.map((train,i)=>{
      if(!i) return world.stock
      const model=fleet(scene,train,grain(35))
      for(const m of model.materials) {
        m.transparent=true
        m.opacity=.68
        m.emissive.set(colors[i]).multiplyScalar(.34)
      }
      return model
    })
    draw.current=time=>{
      const frames=data.results.map(r=>atTime(r.trace,time))
      // Cut between competitors when their positions spread beyond one shot.
      const lane=Math.min(frames.length-1,Math.floor(time/duration*frames.length))
      const focus=frames[lane].x
      world.showChunks(focus,2,7)
      const anchor=at(focus-60)
      camera.position.set(34,37,0).applyQuaternion(anchor.q).add(anchor.p)
      world.showValley(camera.position)
      const target=at(focus-16)
      camera.lookAt(target.p.add(new T.Vector3(-6*lane,1,0).applyQuaternion(target.q)))
      frames.forEach(({x,paired},i)=>{
        const model=models[i],train=trains[i]
        model.reset()
        const size=train.cars.length-(train.banker==='paired'?2:0)+(paired?2:0)
        for(let j=0;j<size;j++) {
          const mid=x-(j+.5)*23.54
          if(Math.abs(mid-focus)>470) continue
          const {p,q}=at(mid)
          p.add(new T.Vector3(-6*i,0,0).applyQuaternion(q))
          model.car(j,p,q,Math.abs(mid-focus)<120?1:2)
        }
      })
      const w=el.clientWidth,h=el.clientHeight
      if(!w||!h) return
      if(el.width!==w||el.height!==h) renderer.setSize(w,h,false)
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
    }
    return ()=>{draw.current=undefined;world.showValley.dispose();disposeScene(scene);renderer.dispose()}
  },[data,duration])
  useEffect(()=>draw.current?.(seconds),[seconds,data])
  return <canvas className="lp-ghosts" ref={canvas} aria-label="Ghost trains"/>
}

export default function Replay({config, actual, exit, choose}: Props) {
  const [data, set] = useState<Comparison>()
  const [failed, fail] = useState(false)
  const [seconds, seek] = useState(0)
  const [round, restart] = useState(0)
  useEffect(() => {
    let active = true
    const pause = new Promise(resolve => setTimeout(resolve, 1800))
    // A boosted drive is re-run on the real engine, so every ghost follows the same physics.
    Promise.all([whatIf(config, actual.boosted ? undefined : actual), pause]).then(([comparison]) => {
      if (active) set(comparison)
    }, () => { if (active) fail(true) })
    return () => { active = false }
  }, [config, actual])
  const duration = Math.max(...(data?.results.map(r => r.seconds) ?? [0]))
  useEffect(() => {
    if (!duration) return
    const start = performance.now()
    function draw(now: number) {
      const elapsed = Math.max(0, now-start)/15000
      seek(Math.min(1,elapsed)*duration)
      if (elapsed < 1) id = requestAnimationFrame(draw)
    }
    let id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [duration,round])
  const finished = seconds >= duration
  const awarded = useRef(false)
  useEffect(() => {
    if (data && finished && actual.completed && !awarded.current) {
      awarded.current = true
      completeRound()
    }
  }, [data, finished, actual.completed])
  useEffect(() => {
    if (data && finished) speakMimo(data.lesson)
  }, [data,finished])

  const order = data?.results.filter(r=>r.completed).sort((a,b)=>a.seconds-b.seconds) ?? []
  return <section className="lp lp-replay">
    <header><button onClick={exit}>← Yard</button>
      <strong>🏅 {config.engine} Pilot · {config.route.at(-1)?.station}</strong>
      {data && <button onClick={()=>{seek(0); restart(round+1)}}>↻ Replay</button>}
    </header>
    {!data ? <h2>{failed ? 'Arrived! Replay unavailable.' : '🚂　Arrived!'}</h2> : <>
      <div>{finished ? 'Mimo · '+data.lesson : '⏱ '+Math.floor(seconds)+' s　·　Watch the ghost trains!'}{actual.boosted&&<small>Real engine power, no kid boost</small>}</div>
      {finished?<div className="lp-podium">
        {order.slice(0,3).map((r,i)=><div key={r.label}>
          <Depot engine={r.config.engine} middle={r.config.middle}/>
          {['🥇 1st','🥈 2nd','🥉 3rd'][i]} · {r.config.engine} · {r===data.results[0]?'⭐ You':r.label}
        </div>)}
      </div>:<Ghosts data={data} seconds={seconds} duration={duration}/>}
      <div className="lp-results">
        {data.results.map((r,i)=>{
          const {x,paired,stopped}=atTime(r.trace,seconds)
          const arrived=r.completed&&seconds>=r.seconds
          return <div key={r.label} style={{color:colors[i]}}>
            {i?r.label:'⭐ You'} · {r.config.engine}
            <small>{arrived?'🏁 '+r.seconds.toFixed(1)+' s':stopped?'⛰ Stopped':paired?'🚂 Banker pushing':Math.round(x)+' m'}</small>
            {(arrived||finished)&&<small>🚂 Banker {isFinite(r.trace.joined)?'✓':'✗'} · ⚡ {Math.round(r.topKmh)} km/h</small>}
            {i>0&&r.completed&&!!r.config.route[0].guideway===!!config.route[0].guideway&&<button onClick={()=>choose(r.config)}>Try that one</button>}
          </div>
        })}
      </div>
    </>}
  </section>
}
