import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { passengerCoach, goodsCounts, goodsRake, configError, engines, modular, allRoutes as routes, preferredRoute, routesByEngine, type Loco, type Config } from './data'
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
const places = {
  kerala: ['🛶','Kerala · Thiruvananthapuram → Kochi → Kasaragod'],
  sakleshpur: ['🌳','Karnataka · Sakleshpur → Subrahmanya'],
  ghatGoods: ['🌳','Karnataka · Sakleshpur → Subrahmanya goods'],
  mysuru: ['🏰','Karnataka · Bengaluru → Mysuru'],
  andhra: ['🌉','Andhra Pradesh · Vijayawada → Rajahmundry → Visakhapatnam'],
  vizagGoods: ['⚓','Andhra Pradesh · Visakhapatnam port goods'],
  assam: ['🍃','Guwahati → New Jalpaiguri'],
  barak: ['🌿','Lumding → Silchar · Barak valley'],
  barakGoods: ['🌿','Lumding → Silchar · Short mixed goods'],
  kashmir: ['🏔️','Kashmir · Jammu Tawi → Srinagar'],
  western: ['🏗️','Mumbai JNPT → Ahmedabad'],
  eastern: ['🌉','Dankuni → Delhi'],
  delhi: ['🏙️', 'Mumbai → Delhi'], bangalore: ['⛰️', 'Chennai → Bangalore'],
  hsrReturn: ['🚅', 'Ahmedabad–Mumbai HSR'],
  pamban: ['🌉', 'Chennai → Rameswaram'], cape: ['🌅', 'Rameswaram → Kanyakumari'],
  island: ['🛕', 'Kanyakumari → Rameswaram'], chennai: ['🌴', 'Rameswaram → Chennai'],
  nilgiri: ['🍃', 'Nilgiri hills'], araku: ['🌄', 'Andhra Pradesh · Araku valley'],
  plains: ['🌾', 'Plains'], kasara: ['⛰️', 'Kasara Ghat'],
  speed: ['🏁', 'Speed track'], hsr: ['🚅', 'Mumbai–Ahmedabad HSR'],
  konkan: ['🌴', 'Konkan'], desert: ['🐪', 'Rajasthan · Jaipur → Jodhpur → Jaisalmer'],
}
const shed = {
  L0: ['🇮🇳', 'Bharat Maglev', 'Our dream line! At speed magnets lift us clear of the wheels on a special guideway. L0 service 500, design 550, record 603 km/h!'],
  WAP7: ['⚡', 'WAP-7', 'Electric engine! It needs the wire on top!'],
  WDP4D: ['⛽', 'WDP-4D', 'This diesel can travel without overhead wires!'],
  WAP7HS: ['⚡', 'WAP-7HS', 'High-speed gearing lets me reach 160 km/h.'],
  Steam: ['🚂', 'Heritage Steam', 'My coal fire makes steam. Hold the horn to blow my whistle!'],
  Freight: ['🪨', 'Coal Freight', 'My heavy coal wagons need a long stop. Brake early!'],
  WAG12B: ['📦','Goods · WAG-12B','Twin sections, 12,000 hp! Brake early with a long rake.'],
  WDG4: ['⛽','Goods · WDG-4','Diesel freight power!'],
  WAG9: ['🚂', 'WAG-9', 'Strong freight engine!'],
  VB: ['🚄', 'Vande Bharat', 'Motors along the train share the work, so we accelerate faster! 160 service · 180 design.'],
  VBS: ['🌙', 'VB Sleeper', 'Vande Bharat Sleeper can reach 200 on the speed track!'],
  E5: ['🚅', 'Bullet train', 'Standard gauge only! 320 service · 350 design.'],
}
const passengerOnly = (place: string, engine: string) => (place==='sakleshpur' && engine!=='Freight') || ['kashmir','assam','barak','kerala','mysuru','andhra','desert'].includes(place)
const times = { day: ['🌞', 'Day'], night: ['🌙', 'Night'], changing: ['🌗', 'Changing'] }
const weathers = { clear: ['☀️', 'Sun'], cloudy: ['☁️', 'Clouds'], rain: ['🌧️', 'Rain'], sandstorm: ['🌪️','Sandstorm'], snow: ['❄️', 'Snow'], fog: ['🌫️', 'Fog'], surprise: ['🎲', 'Surprise'] }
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
    if (b && keys(shed).includes(b.engine)) b.place = preferredRoute(b.engine, b.place)
    if (b && keys(shed).includes(b.engine)
      && Array.isArray(b.cars) && (b.engine === 'Freight'
        ? [10,20,40].includes(b.cars.length) && b.cars.every((c: Kind) => c === 'coal')
        : routes[b.place as Build['place']][0].goods || b.cars.length <= 24)
      && b.cars.every((c: Kind) => keys(stock).includes(c))
      && !configError({ ...b, route: routes[b.place as Build['place']], coaches: (passengerOnly(b.place,b.engine) || routes[b.place as Build['place']][0].goods) ? [...b.cars,'slr'] : [] })) return b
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
  const [savedChoice, chooseSky] = useState(savedSky)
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
  const sky: SkyChoice = (place !== 'kashmir' && savedChoice.weather === 'snow') || (place !== 'desert' && savedChoice.weather === 'sandstorm')
    ? { ...savedChoice, weather:'clear' } : savedChoice
  const unit = modular(engine)
  const middle = build.middle ?? (engine === 'L0' ? 5 : 0)
  const weatherLabel = (w:SkyChoice['weather']) => place==='kerala' && w==='rain' ? 'Monsoon' : weathers[w][1]
  const train = new Train({ engine, middle, trial: build.trial, second: build.second,
    coaches: unit ? [] : [...cars, 'slr'], banker: engine === 'Freight' && (place === 'kasara' || place === 'araku') ? 'paired' : build.banker, route: routes[place] })
  const goods = !!train.route[0].goods
  const mixed = cars[0] === 'covered'
  const count = train.cars.length - (train.banker === 'paired' ? 2 : 0)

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
    if (next.place === 'barakGoods') {
      next = { ...next, second:undefined, banker:undefined, cars:goodsRake(20,true) }
    } else if (routes[next.place][0].goods) {
      next = { ...next, second:undefined, banker:undefined,
        cars: !goods && !undo && next.cars === cars ? goodsRake(20,false) : next.cars }
    } else if (goods && next.cars === cars) next = { ...next, cars:initial.cars }
    else if (build.engine === 'Freight' && next.engine !== 'Freight' && next.cars === build.cars)
      next = { ...next, cars: initial.cars }
    if (next.place === 'sakleshpur') next = { ...next, second:undefined, banker:undefined }
    if (passengerOnly(next.place,next.engine)) next = { ...next, second:undefined, banker:undefined,
      cars:next.cars.every(passengerCoach) ? next.cars : initial.cars }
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
          const nextPlace = preferredRoute(id, place)
          const reason = configError({ engine: id, coaches: routes[nextPlace][0].goods ? [...goodsRake(20,nextPlace === 'barakGoods'),'slr'] : [], route: routes[nextPlace] })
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
      {routesByEngine[engine].map(id => {
        const [icon, name] = places[id]
        return <button key={id} className={'lp-card ' + id} aria-pressed={place === id}
          onClick={() => change({ ...build, place: id,
            second: id === 'desert' || id === 'nilgiri' ? undefined : build.second,
            banker: id === 'desert' || id === 'nilgiri' ? undefined : build.banker }, name + '!')}>
          {icon} <b>{name}</b></button>
      })}
      <button className="lp-sky" aria-label={'Sky: ' + times[sky.time][1]} onClick={() => {
        const all = keys(times), time = all[(all.indexOf(sky.time) + 1) % all.length]
        nextSky({ time }, times[time][1] + '!')
      }}>{times[sky.time][0]}</button>
      <button className="lp-sky" aria-label={'Weather: ' + weatherLabel(sky.weather)} onClick={() => {
        const all = keys(weathers).filter(w => (w !== 'snow' || place === 'kashmir') && (w !== 'sandstorm' || place === 'desert')), weather = all[(all.indexOf(sky.weather) + 1) % all.length]
        nextSky({ weather }, weatherLabel(weather) + '!')
      }}>{weathers[sky.weather][0]}</button>
    </div>
    <div className="lp-yard" ref={yard}>
      <strong>{count}</strong>
      <div><div className="lp-dots" aria-hidden="true">{'●'.repeat(count)}</div>
        <Depot engine={engine} goods={goods} cars={cars} second={build.second} middle={middle}/>
        <div className="lp-track"  aria-label="Train">
          {unit ? Array.from({ length: count }, (_, i) => <span key={i}>{!i || i === count-1 ? shed[engine][0] : '🚃'}</span>) : <>
            <span>🚂</span>{(build.second || engine === 'WAG12B') && <span>🚂</span>}{cars.map((c, i) => <span key={i} aria-label={goods && mixed && c === 'flat' ? 'Steel coils' : stock[c][1]}>{stock[c][0]}</span>)}
            <span aria-label="SLR">🔒</span>
          </>}
        </div>
      </div>
      <button aria-label="Guard" onClick={() => { signal(wave + 1); cue('guard'); say('Green flag! All aboard!') }}>
        👮<em key={wave} className={wave ? 'lp-wave' : ''}>⚑</em>
      </button>
    </div>
    {place === 'barakGoods' ? <div className="lp-options">
      <VehiclePicture id="mixed"/>20 mixed wagons · 🔒 Brake van last
    </div> : goods ? <div className="lp-options">
      <button aria-pressed={!mixed} onClick={() => change({...build,cars:goodsRake(cars.length,false)},'Double-stack containers!')}>
        <VehiclePicture id="stack"/>Double-stack containers</button>
      <button aria-pressed={mixed} onClick={() => change({...build,cars:goodsRake(cars.length,true)},'Covered wagons, tanks and steel coils!')}>
        <VehiclePicture id="mixed"/>Mixed goods</button>
      {goodsCounts.map(n => <button key={n} aria-pressed={cars.length === n}
        onClick={() => change({...build,cars:goodsRake(n,mixed)},n+' wagons!')}>{n} wagons</button>)}
      <span>🔒 Brake van last</span>
    </div> : engine === 'Freight' ? <div className="lp-options">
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
      {!passengerOnly(place,engine) && <><span>🚂 + 🚂 Double-header</span>
      {keys(shed).filter((id): id is Loco => !modular(id) && id !== 'Steam' && id !== 'Freight' && id !== 'WAG12B' && id !== 'WDG4').map(id =>
        <button key={id} aria-label={'Second ' + id} aria-pressed={build.second === id} onClick={() => {
          const second = build.second === id ? undefined : id
          const error = configError({ ...train.config, second })
          if (error) return say(error)
          change({ ...build, second }, second ? 'Two engines pull together!' : 'One engine!')
        }}>{shed[id][0]} + {shed[id][1]}</button>)}</>}
      <button onClick={() => say('The guard rides last. I keep the van there for you!')}><VehiclePicture id="slr"/>🔒 SLR last</button>
    </div>
    <div className="lp-options">
      {keys(stock).filter(kind => (!passengerOnly(place,engine)) || passengerCoach(kind)).map(kind => <button key={kind} style={{ touchAction: 'none' }}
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
