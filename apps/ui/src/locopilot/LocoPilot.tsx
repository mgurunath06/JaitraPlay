import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { configError, engines, modular, yardRoutes, guideways, type Loco, type Config } from './data'
import { Train } from './physics'
import { tokenCount, Tokens, VehiclePicture } from './Cab'
import Drive from './Drive'
import { sceneryFiles } from './assets'
import { Depot } from './Depot'
import { cue } from './sound'
import { CameraPanel } from '../camera/CameraPanel'
import { readSettings } from '../setup/settings'
import { defaultSky, type SkyChoice } from './weather'
import './pilot.css'

const stock = {
  chair: ['💺', 'Chair car'], ac3: ['❄️', 'AC 3-tier'], sleeper: ['🛏️', 'Sleeper'],
  coal: ['🪨', 'BOXN coal'], tank: ['🛢️', 'Tank'], flat: ['📦', 'Container flat'], covered: ['🚃', 'Covered wagon'],
  general: ['👪', 'General'], pantry: ['🍲', 'Pantry'],
}
const routes = { ...yardRoutes, ...guideways }
const places = {
  pamban: ['🌉', 'Chennai → Rameswaram'], cape: ['🌅', 'Rameswaram → Kanyakumari'],
  island: ['🛕', 'Kanyakumari → Rameswaram'], chennai: ['🌴', 'Rameswaram → Chennai'],
  plains: ['🌾', 'Plains'], kasara: ['⛰️', 'Kasara Ghat'],
  speed: ['🏁', 'Speed track'], hsr: ['🚅', 'Mumbai–Ahmedabad HSR'],
  konkan: ['🌴', 'Konkan'], desert: ['🐪', 'Desert'],
}
const shed = {
  L0: ['🇮🇳', 'Bharat Maglev', 'Our dream line! At speed magnets lift us clear of the wheels on a special guideway. L0 service 500, design 550, record 603 km/h!'],
  WAP7: ['⚡', 'WAP-7', 'Electric engine! It needs the wire on top!'],
  WDP4D: ['⛽', 'WDP-4D', 'This diesel can travel without overhead wires!'],
  WAP7HS: ['⚡', 'WAP-7HS', 'High-speed gearing lets me reach 160 km/h.'],
  Steam: ['🚂', 'Heritage Steam', 'My coal fire makes steam. Hold the horn to blow my whistle!'],
  Freight: ['🪨', 'Coal Freight', 'My heavy coal wagons need a long stop. Brake early!'],
  WAG9: ['🚂', 'WAG-9', 'Strong freight engine!'],
  VB: ['🚄', 'Vande Bharat', 'Motors along the train share the work, so we accelerate faster! 160 service · 180 design.'],
  VBS: ['🌙', 'VB Sleeper', 'Vande Bharat Sleeper can reach 200 on the speed track!'],
  E5: ['🚅', 'Bullet train', 'Standard gauge only! 320 service · 350 design.'],
}
const times = { day: ['🌞', 'Day'], night: ['🌙', 'Night'], changing: ['🌗', 'Changing'] }
const weathers = { clear: ['☀️', 'Sun'], cloudy: ['☁️', 'Clouds'], rain: ['🌧️', 'Rain'], fog: ['🌫️', 'Fog'], surprise: ['🎲', 'Surprise'] }
function savedSky(): SkyChoice {
  try {
    const s = JSON.parse(localStorage.getItem('locopilot.sky') ?? 'null')
    if (s && Object.hasOwn(times, s.time) && Object.hasOwn(weathers, s.weather)) return s
  } catch { /* Storage is optional. */ }
  return defaultSky
}
type Kind = keyof typeof stock
type Build = Pick<Config, 'second' | 'middle' | 'trial'> & { engine: keyof typeof shed, cars: Kind[], place: keyof typeof places, banker?: Config['banker'] }
const initial: Build = { engine: 'WAP7', cars: ['chair'], place: 'plains' }
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]

function restore(): Build {
  try {
    const b = JSON.parse(localStorage.getItem('locopilot.yard') ?? 'null')
    if (b && ['VB8', 'VB16', 'VB20'].includes(b.engine)) {
      b.middle = Number(b.engine.slice(2)) - 2
      b.engine = 'VB'
    }
    if (b && keys(shed).includes(b.engine) && keys(places).includes(b.place)
      && Array.isArray(b.cars) && (b.engine === 'Freight'
        ? [10,20,40].includes(b.cars.length) && b.cars.every((c: Kind) => c === 'coal')
        : b.cars.length <= 24)
      && b.cars.every((c: Kind) => keys(stock).includes(c))
      && !configError({ ...b, route: routes[b.place as Build['place']], coaches: [] })) return b
  } catch { /* Storage is optional. */ }
  return initial
}

function PilotSetup() {
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  const [lean,setLean]=useState(()=>localStorage.getItem('locopilot.lean')==='on')
  return <>
    <button onClick={()=>{dialog.current?.showModal();setOpen(true)}}>⚙ Setup</button>
    <dialog ref={dialog} onClose={()=>setOpen(false)}>
      <label><input type="checkbox" checked={lean} onChange={e=>{
        localStorage.setItem('locopilot.lean',e.target.checked?'on':'off')
        setLean(e.target.checked)
      }}/> Body lean with camera (beta)</label>
      {open&&lean&&<CameraPanel settings={readSettings()} simple/>}
      <button onClick={()=>dialog.current?.close()}>Done</button>
    </dialog>
  </>
}

export default function LocoPilot({ home }: { home: () => void }) {
  const [build, set] = useState(restore)
  const [driving, drive] = useState<Train | null>(null)
  const [sky, chooseSky] = useState(savedSky)
  const [history, remember] = useState<Build[]>([])
  const [wave, signal] = useState(0)
  const [turn, rotate] = useState(0)
  const [hint, caption] = useState('Pick an engine!')
  const yard = useRef<HTMLDivElement>(null)
  const drag = useRef<Kind | null>(null)
  const files = useRef<ReturnType<typeof sceneryFiles>>(undefined)
  const surface = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    if (driving || !window.WebGL2RenderingContext) return
    files.current ??= sceneryFiles()
    // Extension queries can wait for queued depot draws. Acquire them before
    // the previews start and hand this same context to the driving renderer.
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) return
    gl.getExtension('EXT_color_buffer_float')
    gl.getExtension('EXT_texture_filter_anisotropic')
    surface.current = canvas
    return () => { surface.current = null }
  }, [driving])
  const takeFiles = useCallback(() => {
    const loaded = files.current
    files.current = undefined
    return loaded
  }, [])
  useEffect(() => () => {
    files.current?.close()
    files.current?.dispose()
    files.current = undefined
  }, [])
  const { engine, cars, place } = build
  const unit = modular(engine)
  const middle = build.middle ?? (engine === 'L0' ? 5 : 0)
  const train = new Train({ engine, middle, trial: build.trial, second: build.second,
    coaches: unit ? [] : [...cars, 'slr'], banker: build.banker, route: routes[place] })
  const count = train.engine.cars || 2 + cars.length + Number(!!build.second)

  function say(message: string) {
    caption(message)
    speakMimo(message)
  }
  function nextSky(delta: Partial<SkyChoice>, message: string) {
    const next = { ...sky, ...delta }
    chooseSky(next)
    say(message)
    try { localStorage.setItem('locopilot.sky', JSON.stringify(next)) } catch { /* Play offline. */ }
  }
  function change(next: Build, message: string, undo = false) {
    if (build.engine === 'Freight' && next.engine !== 'Freight' && next.cars === build.cars)
      next = { ...next, cars: initial.cars }
    remember(undo ? history.slice(0, -1) : [...history.slice(-99), build])
    set(next)
    say(message)
    try { localStorage.setItem('locopilot.yard', JSON.stringify(next)) } catch { /* Play offline. */ }
  }
  function add(kind: Kind) {
    if (cars.length === 24) return say('All 24 are here! Tap undo to swap a coach.')
    change({ ...build, cars: [...cars, kind] }, stock[kind][1] + '! ' + (count + 1) + ' vehicles.')
  }

  if (driving) return <Drive train={driving} sky={sky} takeFiles={takeFiles} surface={surface.current} exit={() => drive(null)} choose={config => {
    drive(null)
    const legacy = !modular(config.engine) && engines[config.engine].cars
    change({ engine: legacy ? 'VB' : config.engine as Build['engine'], place, banker: config.banker,
      second: config.second, trial: config.trial, middle: legacy ? legacy - 2 : config.middle,
      cars: engines[config.engine].cars ? cars : config.coaches.filter((c): c is Kind => c !== 'slr') },
      config.engine + ' ready!' + (config.banker === 'paired' ? ' Two helpers are here!' : ''))
  }}/>
  return <section className="lp">
    <header>
      <button aria-label="Home" onClick={home}>🏠</button>
      <PilotSetup/>
      <strong>Jaitra Loco Pilot</strong>
      <span aria-live="polite">{hint}</span>
      <button aria-label="Drive" onClick={() => drive(train)}>Drive ▶</button>
      <button aria-label="Undo" onClick={() => history.length
        ? change(history[history.length - 1], 'Back one step!', true)
        : say('Ready to build!')}>↶</button>
    </header>
    <div className="lp-shed">
      <Depot engine={engine} turn={turn}/>
      <div className="lp-options">
        {keys(shed).map(id => {
          const [icon, name, fact] = shed[id]
          const nextPlace = id === 'L0' ? (engine === id ? place : 'pamban') : id === 'E5' ? 'hsr' : place === 'hsr' || engine === 'L0' ? 'speed' : place
          const reason = configError({ engine: id, coaches: [], route: routes[nextPlace] })
          return <button key={id} aria-pressed={id === engine} aria-disabled={!!reason}
            onClick={() => {
              if (reason) return say(name + '. ' + reason)
              rotate(turn + 1)
              change({ ...build, engine: id, place: nextPlace,
                cars: id === 'Freight' && id !== engine ? Array(10).fill('coal') : cars,
                second: id === 'Freight' || modular(id) ? undefined : build.second, trial: id === engine && build.trial,
                middle: id === engine ? middle : id === 'L0' ? 5 : 0, banker: modular(id) ? undefined : build.banker }, name + '! ' + fact)
            }}><VehiclePicture id={id}/>{icon} {name}{reason && <small>Needs wires</small>}</button>
        })}
      </div>
    </div>
    <div className="lp-options">
      {keys(places).map(id => {
        const [icon, name] = places[id]
        const diesel = id === 'desert' && engine !== 'WDP4D' && engine !== 'Steam'
        const next = id in guideways ? 'L0' : id === 'hsr' ? 'E5' : diesel ? 'WDP4D' : engine === 'L0' || engine === 'E5' ? 'VB' : engine
        return <button key={id} className={'lp-card ' + id} aria-pressed={place === id}
          onClick={() => change({ ...build, place: id, engine: next,
            second: id === 'desert' || modular(next) ? undefined : build.second,
            banker: id === 'desert' || modular(next) ? undefined : build.banker,
            middle: next === engine ? middle : next === 'L0' ? 5 : 0, trial: next === engine && build.trial },
            name + (next === 'L0' ? '! Our dream maglev floats over Pamban on a special track!' : diesel ? '! No wires here. Let’s take the WDP-4D diesel!' : '!'))}>
          {icon} <b>{name}</b></button>
      })}
      <button className="lp-sky" aria-label={'Sky: ' + times[sky.time][1]} onClick={() => {
        const all = keys(times), time = all[(all.indexOf(sky.time) + 1) % all.length]
        nextSky({ time }, times[time][1] + '!')
      }}>{times[sky.time][0]}</button>
      <button className="lp-sky" aria-label={'Weather: ' + weathers[sky.weather][1]} onClick={() => {
        const all = keys(weathers), weather = all[(all.indexOf(sky.weather) + 1) % all.length]
        nextSky({ weather }, weathers[weather][1] + '!')
      }}>{weathers[sky.weather][0]}</button>
    </div>
    <div className="lp-yard" ref={yard}>
      <strong>{count}</strong>
      <div><div className="lp-dots" aria-hidden="true">{'●'.repeat(count)}</div>
        <Depot engine={engine} cars={cars} second={build.second} middle={middle}/>
        <div className="lp-track"  aria-label="Train">
          {unit ? Array.from({ length: count }, (_, i) => <span key={i}>{!i || i === count-1 ? shed[engine][0] : '🚃'}</span>) : <>
            <span>🚂</span>{build.second && <span>🚂</span>}{cars.map((c, i) => <span key={i} aria-label={stock[c][1]}>{stock[c][0]}</span>)}
            <span aria-label="SLR">🔒</span>
          </>}
        </div>
      </div>
      <button aria-label="Guard" onClick={() => { signal(wave + 1); cue('guard'); say('Green flag! All aboard!') }}>
        👮<em key={wave} className={wave ? 'lp-wave' : ''}>⚑</em>
      </button>
    </div>
    {engine === 'Freight' ? <div className="lp-options">
      {[10,20,40].map(n => <button key={n} aria-pressed={cars.length === n}
        onClick={() => change({ ...build, cars: Array(n).fill('coal') }, n + ' coal wagons and a brake van!')}>
        <VehiclePicture id="coal"/>{n} coal wagons</button>)}
      <span>🔒 Brake van last</span>
    </div> : unit ? <div className="lp-options">
      {engine === 'L0' ? <>
        <span>🇮🇳 Bharat Maglev · 500 km/h · Magnets lift us above the guideway!</span>
        {[7, 12, 16].map(n => <button key={n} aria-pressed={count === n}
          onClick={() => change({ ...build, middle: n - 2 }, n + ' cars!')}>{n} cars</button>)}
      </> : <>
      <span>{shed[engine][0]} 🚃 {shed[engine][0]} · Matching cars only · ⚡ Every other car powered
        <small>{engine === 'E5' ? 'HSR only · 16 max · 320 service / 350 design' :
          engine === 'VB' ? '160 service / 180 design' : 'Vande Bharat Sleeper · 200 km/h on speed track'}</small></span>
      <button onClick={() => middle >= (engine === 'E5' ? 14 : 24)
        ? say('Full train! Tap undo to remove a car.')
        : change({ ...build, middle: middle + 1 }, (count + 1) + ' cars!')}>🚃 + {shed[engine][1]} car</button>
      {engine === 'E5' && <button aria-pressed={!!build.trial} onClick={() =>
        change({ ...build, trial: !build.trial }, build.trial ? 'Service at 320!' : 'Trial at 330!')}>🏁 Trial run · 330</button>}
      </>}
    </div> : <>
    <div className="lp-options">
      <button onClick={() => cars.length
        ? change({ ...build, cars: cars.slice(0, -1) }, 'Removed ' + stock[cars[cars.length-1]][1])
        : say('Only the engine and guard van remain!')}>− Last car</button>
      <span>🚂 + 🚂 Double-header</span>
      {keys(shed).filter((id): id is Loco => !modular(id) && id !== 'Steam' && id !== 'Freight').map(id =>
        <button key={id} aria-label={'Second ' + id} aria-pressed={build.second === id} onClick={() => {
          const second = build.second === id ? undefined : id
          const error = configError({ ...train.config, second })
          if (error) return say(error)
          change({ ...build, second }, second ? 'Two engines pull together!' : 'One engine!')
        }}>{shed[id][0]} + {shed[id][1]}</button>)}
      <button onClick={() => say('The guard rides last. I keep the van there for you!')}><VehiclePicture id="slr"/>🔒 SLR last</button>
    </div>
    <div className="lp-options">
      {keys(stock).map(kind => <button key={kind} style={{ touchAction: 'none' }}
          onPointerDown={e => {
            if (!e.currentTarget.setPointerCapture) return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = kind
          }}
          onPointerCancel={e => { drag.current = null; e.currentTarget.style.translate = '' }}
          onPointerMove={e => {
            if (drag.current !== kind) return
            const el = e.currentTarget
            el.style.translate = ''
            const box = el.getBoundingClientRect()
            el.style.translate = (e.clientX - box.left - box.width / 2) + 'px ' + (e.clientY - box.top - box.height / 2) + 'px'
          }}
          onPointerUp={e => {
            e.currentTarget.style.translate = ''
            const box = yard.current?.getBoundingClientRect()
            if (box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) {
              drag.current = null
              add(kind)
            }
          }}
          onClick={e => { if (!e.detail || drag.current === kind) add(kind); drag.current = null }}>
          <VehiclePicture id={kind}/>{stock[kind][0]} <b>{stock[kind][1]}</b></button>)}
    </div>
    </>}
    <Tokens pull={tokenCount(train.cars.reduce((sum,c)=>sum+c.te,0))}
      load={tokenCount(train.cars.reduce((sum,c)=>sum+c.mass,0)/2)}/>
  </section>
}
