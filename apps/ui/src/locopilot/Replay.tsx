import { useEffect, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { whatIf } from './client'
import { ratings, type Config } from './data'
import { atTime } from './trace'
import type { Trip } from './whatif'
import './replay.css'

type Comparison = Awaited<ReturnType<typeof whatIf>>
type Props = { config: Config, actual: Trip, exit: () => void, choose: (c: Config) => void }

export default function Replay({config, actual, exit, choose}: Props) {
  const [data, set] = useState<Comparison>()
  const [failed, fail] = useState(false)
  const [seconds, seek] = useState(0)
  const [round, restart] = useState(0)
  useEffect(() => {
    let active = true
    const pause = new Promise(resolve => setTimeout(resolve, 1800))
    Promise.all([whatIf(config, actual), pause]).then(([comparison]) => {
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
  useEffect(() => {
    if (data && finished) speakMimo(data.lesson)
  }, [data,finished])

  const length = config.route.reduce((sum,s) => sum+s.length,0)
  const order = data?.results.filter(r=>r.completed).sort((a,b)=>a.seconds-b.seconds) ?? []
  return <section className="lp lp-replay">
    <header><button onClick={exit}>← Yard</button>
      <strong>🏅 {config.engine} Pilot · {config.route.at(-1)?.station}</strong>
      {data && <button onClick={()=>{seek(0); restart(round+1)}}>↻ Replay</button>}
    </header>
    {!data ? <h2>{failed ? 'Arrived! Replay unavailable.' : '🚂　Arrived!'}</h2> : <>
      <div>{finished ? 'Mimo · '+data.lesson : '⏱ '+Math.floor(seconds)+' s　·　Watch the ghost trains!'}</div>
      {data.results.map((r,i)=>{
        const {x,paired,stopped} = atTime(r.trace,seconds)
        const cars = ratings(r.config).cars || r.config.coaches.length+1+Number(!!r.config.second)
        const arrived = r.completed && seconds>=r.seconds
        return <div className="lp-lane" key={r.label}>
          <div>{i ? r.label : '⭐ You'} <small>{r.config.engine} · {cars} vehicles</small></div>
          <div>
            <svg viewBox="0 0 900 58" aria-label={r.label+' side view'}>
              <path d="M0 49H900" stroke="#b1d5de" strokeWidth="5"/>
              <path d="M0 54H900" stroke="#759ba7" strokeWidth="6" strokeDasharray="5 10"/>
              <path d="M890 48V3h-24v14h24" fill="#ffca56" stroke="#fff"/>
              <g transform={`translate(${210+675*x/length} 0)`} opacity={i ? .58 : 1}>
                {Array.from({length: Math.min(cars-1,8)},(_,j)=>
                  <g key={j} transform={`translate(${-52-j*21} 0)`}>
                    <rect y="28" width="19" height="16" rx="3" fill={i?'#a0efff':'#ffcf63'}/>
                    <path d="M3 34h13" stroke="#164360" strokeWidth="5" strokeDasharray="5 2"/>
                    <circle cx="9" cy="45" r="3" fill="#101d31"/>
                  </g>)}
                <path d="M-31 44V20h22L0 33v11Z" fill={i?'#71eaff':'#ff984a'}/>
                <path d="M-15 24h5l5 9h-10Z" fill="#15324a"/>
                <circle cx="-24" cy="44" r="4"/><circle cx="-7" cy="44" r="4"/>
                {paired && <text x={-96-Math.min(cars-1,8)*21} y="43" fontSize="23">🚂🚂</text>}
              </g>
            </svg>
            <span>{arrived ? '#'+(order.indexOf(r)+1)+' 🏁 '+r.seconds.toFixed(1)+' s' :
              stopped ? '⛰ Stopped' : paired ? '🚂 Banker pushing' : Math.round(x)+' m'}
              {(arrived || finished) && <>　🚂 Banker {isFinite(r.trace.joined)?'✓':'✗'}　⚡ {Math.round(r.topKmh)} km/h</>}
            </span>
          </div>
          {i>0 && r.completed && <button onClick={()=>choose(r.config)}>Try that one</button>}
        </div>
      })}
    </>}
  </section>
}
