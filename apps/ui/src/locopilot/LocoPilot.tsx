import { useRef, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { configError, engines, modular, yardRoutes as routes, type Loco, type Config } from './data'
import { Train } from './physics'
import { Tokens } from './Cab'
import Drive from './Drive'
import { Depot } from './Depot'
import { cue } from './sound'
import { CameraPanel } from '../camera/CameraPanel'
import { readSettings } from '../setup/settings'
import './pilot.css'

const stock = {
  chair: ['💺', 'Chair car'], ac3: ['❄️', 'AC 3-tier'], sleeper: ['🛏️', 'Sleeper'],
  coal: ['🪨', 'BOXN coal'], tank: ['🛢️', 'Tank'], flat: ['📦', 'Container flat'], covered: ['🚃', 'Covered wagon'],
  general: ['👪', 'General'], pantry: ['🍲', 'Pantry'],
}
const places = {
  plains: ['🌾', 'Plains'], kasara: ['⛰️', 'Kasara Ghat'],
  speed: ['🏁', 'Speed track'], hsr: ['🚅', 'Mumbai–Ahmedabad HSR'],
  konkan: ['🌴', 'Konkan'], desert: ['🐪', 'Desert'],
}
const shed = {
  WAP7: ['⚡', 'WAP-7', 'Electric engine! It needs the wire on top!'],
  WDP4D: ['⛽', 'WDP-4D', 'This diesel can travel without overhead wires!'],
  WAP7HS: ['⚡', 'WAP-7HS', 'High-speed gearing lets me reach 160 km/h.'],
  WAG9: ['🚂', 'WAG-9', 'Strong freight engine!'],
  VB: ['🚄', 'Vande Bharat', 'Motors along the train share the work, so we accelerate faster! 160 service · 180 design.'],
  VBS: ['🌙', 'VB Sleeper', 'Vande Bharat Sleeper can reach 200 on the speed track!'],
  E5: ['🚅', 'Bullet train', 'Standard gauge only! 320 service · 350 design.'],
}
type Kind = keyof typeof stock
type Build = Pick<Config, 'second' | 'middle' | 'trial'> & { engine: keyof typeof shed, cars: Kind[], place: keyof typeof places, banker?: Config['banker'] }
const initial: Build = { engine: 'WAP7', cars: ['chair'], place: 'plains' }
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]

function VehiclePicture({ id }: { id: Kind | keyof typeof shed | 'slr' }) {
  const cab = id in shed
  const color = id === 'WAG9' ? '#16865b' : id === 'WDP4D' ? '#2861b5' :
    id === 'E5' ? '#00978b' : cab ? '#e2e9ee' : id === 'covered' ? '#965439' : '#ca4036'
  return <svg viewBox="0 0 104 36" aria-hidden="true" className="lp-picture">
    <path d="M2 33H102" stroke="#788990" strokeWidth="2"/>
    {[16,26,78,88].map(x => <circle key={x} cx={x} cy="28" r="5" fill="#263542"/>)}
    <path d="M5 25H99" stroke="#233844" strokeWidth="4"/>
    {id === 'tank' ? <rect x="7" y="3" width="90" height="21" rx="10" fill="#8197a6"/> :
      id === 'coal' ? <><path d="M9 15L19 5L39 9L63 4L94 15" fill="#232c36"/>
        <path d="M6 11H98L94 24H10Z" fill="#90503c"/></> :
      id === 'flat' ? <><rect x="7" y="5" width="44" height="19" fill="#bd5636"/>
        <rect x="53" y="5" width="44" height="19" fill="#30669c"/></> :
      <><path d={id === 'VB' || id === 'VBS' || id === 'E5' ? 'M5 24Q9 17 33 4H98V24Z' : 'M6 24V7Q6 4 10 4H94Q98 4 98 7V24Z'}
        stroke="#41505c" fill={color}/>
        {id !== 'covered' && <path d={cab ? 'M30 11H94' : 'M10 11H94'} stroke="#163449" strokeWidth="7" strokeDasharray="9 3"/>}
        <path d="M17 19H98" stroke={id === 'E5' ? '#fe4589' : cab ? '#ec9526' : '#f2dfbd'} strokeWidth="3"/>
        {id === 'slr' && <path d="M76 6L93 22M93 6L76 22" stroke="#ffe146" strokeWidth="4"/>}</>}
  </svg>
}

function restore(): Build {
  try {
    const b = JSON.parse(localStorage.getItem('locopilot.yard') ?? 'null')
    if (b && ['VB8', 'VB16', 'VB20'].includes(b.engine)) {
      b.middle = Number(b.engine.slice(2)) - 2
      b.engine = 'VB'
    }
    if (b && keys(shed).includes(b.engine) && keys(places).includes(b.place)
      && Array.isArray(b.cars) && b.cars.length <= 24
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
  const [history, remember] = useState<Build[]>([])
  const [wave, signal] = useState(0)
  const [turn, rotate] = useState(0)
  const [hint, caption] = useState('Pick an engine!')
  const yard = useRef<HTMLDivElement>(null)
  const drag = useRef<Kind | null>(null)
  const { engine, cars, place } = build
  const unit = modular(engine)
  const middle = build.middle ?? 0
  const train = new Train({ engine, middle, trial: build.trial, second: build.second,
    coaches: unit ? [] : [...cars, 'slr'], banker: build.banker, route: routes[place] })
  const count = train.engine.cars || 2 + cars.length + Number(!!build.second)

  function say(message: string) {
    caption(message)
    speakMimo(message)
  }
  function change(next: Build, message: string, undo = false) {
    remember(undo ? history.slice(0, -1) : [...history.slice(-99), build])
    set(next)
    say(message)
    try { localStorage.setItem('locopilot.yard', JSON.stringify(next)) } catch { /* Play offline. */ }
  }
  function add(kind: Kind) {
    if (cars.length === 24) return say('All 24 are here! Tap undo to swap a coach.')
    change({ ...build, cars: [...cars, kind] }, stock[kind][1] + '! ' + (count + 1) + ' vehicles.')
  }

  if (driving) return <Drive train={driving} exit={() => drive(null)} choose={config => {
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
          const nextPlace = id === 'E5' ? 'hsr' : place === 'hsr' ? 'speed' : place
          const reason = configError({ engine: id, coaches: [], route: routes[nextPlace] })
          return <button key={id} aria-pressed={id === engine} aria-disabled={!!reason}
            onClick={() => {
              if (reason) return say(name + '. ' + reason)
              rotate(turn + 1)
              change({ ...build, engine: id, place: nextPlace,
                second: modular(id) ? undefined : build.second, trial: id === engine && build.trial,
                middle: id === engine ? middle : 0, banker: modular(id) ? undefined : build.banker }, name + '! ' + fact)
            }}><VehiclePicture id={id}/>{icon} {name}{reason && <small>Needs wires</small>}</button>
        })}
      </div>
    </div>
    <div className="lp-options">
      {keys(places).map(id => {
        const [icon, name] = places[id]
        const diesel = id === 'desert' && engine !== 'WDP4D'
        const next = id === 'hsr' ? 'E5' : diesel ? 'WDP4D' : engine === 'E5' ? 'VB' : engine
        return <button key={id} className={'lp-card ' + id} aria-pressed={place === id}
          onClick={() => change({ ...build, place: id, engine: next,
            second: id === 'desert' || modular(next) ? undefined : build.second,
            banker: id === 'desert' || id === 'hsr' ? undefined : build.banker,
            middle: next === engine ? middle : 0, trial: next === engine && build.trial },
            name + (diesel ? '! No wires here. Let’s take the WDP-4D diesel!' : '!'))}>
          {icon} <b>{name}</b></button>
      })}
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
    {unit ? <div className="lp-options">
      <span>{shed[engine][0]} 🚃 {shed[engine][0]} · Matching cars only · ⚡ Every other car powered
        <small>{engine === 'E5' ? 'HSR only · 16 max · 320 service / 350 design' :
          engine === 'VB' ? '160 service / 180 design' : 'Vande Bharat Sleeper · 200 km/h on speed track'}</small></span>
      <button onClick={() => middle >= (engine === 'E5' ? 14 : 24)
        ? say('Full train! Tap undo to remove a car.')
        : change({ ...build, middle: middle + 1 }, (count + 1) + ' cars!')}>🚃 + {shed[engine][1]} car</button>
      {engine === 'E5' && <button aria-pressed={!!build.trial} onClick={() =>
        change({ ...build, trial: !build.trial }, build.trial ? 'Service at 320!' : 'Trial at 330!')}>🏁 Trial run · 330</button>}
    </div> : <>
    <div className="lp-options">
      <button onClick={() => cars.length
        ? change({ ...build, cars: cars.slice(0, -1) }, 'Removed ' + stock[cars[cars.length-1]][1])
        : say('Only the engine and guard van remain!')}>− Last car</button>
      <span>🚂 + 🚂 Double-header</span>
      {keys(shed).filter((id): id is Loco => !modular(id)).map(id =>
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
    <Tokens pull={train.cars.reduce((sum,c)=>sum+c.te,0)} load={train.cars.reduce((sum,c)=>sum+c.mass,0)/2}/>
  </section>
}
