import { useRef, useState } from 'react'
import { speakMimo } from '../components/mimo'
import { configError, engines, routes, type Coach, type Config } from './data'
import { Train } from './physics'
import Drive from './Drive'
import './pilot.css'

const stock = {
  chair: ['💺', 'Chair car'], ac3: ['❄️', 'AC 3-tier'], sleeper: ['🛏️', 'Sleeper'],
  general: ['👪', 'General'], pantry: ['🍲', 'Pantry'],
}
const places = {
  plains: ['🌾', 'Plains'], kasara: ['⛰️', 'Kasara Ghat'],
  konkan: ['🌴', 'Konkan'], desert: ['🐪', 'Desert'],
}
const shed = {
  WAP7: ['⚡', 'WAP-7', 'Electric engine! It needs the wire on top!'],
  WDP4D: ['⛽', 'WDP-4D', 'This diesel can travel without overhead wires!'],
  VB8: ['🚄', 'Vande Bharat', 'Its motors are spread through the train!'],
}
type Kind = keyof typeof stock
type Build = { engine: Config['engine'], cars: Kind[], place: keyof typeof places }
const initial: Build = { engine: 'WAP7', cars: ['chair'], place: 'plains' }
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]

function restore(): Build {
  try {
    const b = JSON.parse(localStorage.getItem('locopilot.yard') ?? 'null')
    if (b && keys(engines).includes(b.engine) && keys(places).includes(b.place)
      && Array.isArray(b.cars) && b.cars.length >= 1 && b.cars.length <= 24
      && b.cars.every((c: Kind) => keys(stock).includes(c))
      && !configError({ engine: b.engine, route: routes[b.place as Build['place']], coaches: [] })) return b
  } catch { /* Storage is optional. */ }
  return initial
}

function whistle() {
  if (!window.AudioContext) return
  const ctx = new AudioContext()
  const volume = ctx.createGain()
  volume.connect(ctx.destination)
  const t = ctx.currentTime
  volume.gain.setValueAtTime(0, t)
  volume.gain.linearRampToValueAtTime(.08, t + .06)
  volume.gain.linearRampToValueAtTime(0, t + .7)
  for (const pitch of [740, 988]) {
    const tone = ctx.createOscillator()
    tone.frequency.value = pitch
    tone.connect(volume)
    tone.start()
    tone.stop(t + .72)
    if (pitch === 988) tone.onended = () => void ctx.close()
  }
}

function Preview({ train }: { train: Train }) {
  // Compare loaded mass and rated tractive effort against their fleet maxima.
  const mass = train.cars.reduce((sum, c) => sum + c.mass, 0)
  return <div className="lp-bars">
    <label>🏋️ <progress aria-label="Heavy" max={1400} value={mass} /></label>
    <label>💪 <progress aria-label="Pull" max={engines.VB20.te} value={train.engine.te} /></label>
  </div>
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
  const fixed = engines[engine].cars
  const model = engine === 'WAP7' || engine === 'WDP4D' ? engine : 'VB8'
  const count = fixed || cars.length
  const coaches: Coach[] = fixed ? [] : [...cars, 'slr']
  const train = new Train({ engine, coaches, route: routes[place] })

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
    change({ ...build, cars: [...cars, kind] }, stock[kind][1] + '! ' + (count + 1) + ' coaches.')
  }

  if (driving) return <Drive train={driving} exit={() => drive(null)}/>
  return <section className="lp">
    <header>
      <button aria-label="Home" onClick={home}>🏠</button>
      <strong>Jaitra Loco Pilot</strong>
      <span aria-live="polite">{hint}</span>
      <button aria-label="Drive" onClick={() => drive(train)}>Drive ▶</button>
      <button aria-label="Undo" onClick={() => history.length
        ? change(history[history.length - 1], 'Back one step!', true)
        : say('Ready to build!')}>↶</button>
    </header>
    <div className="lp-shed">
      <div className="lp-stage" aria-hidden="true" data-model={model}>
        <div className="lp-table" style={{ transform: 'rotateX(65deg) rotateZ(' + (turn * 360 - 15) + 'deg)' }}>
          <div className="lp-body"><i/><i/><i/><i/><i/></div>
        </div>
      </div>
      <div className="lp-options">
        {keys(shed).map(id => {
          const [icon, name, fact] = shed[id]
          const reason = configError({ ...train.config, engine: id })
          return <button key={id} aria-pressed={id === model} aria-disabled={!!reason}
            onClick={() => {
              if (reason) return say(name + '. ' + reason)
              rotate(turn + 1)
              change({ ...build, engine: model === id ? engine : id }, name + '! ' + fact)
            }}>{icon} {name}{reason && <small>Needs wires</small>}</button>
        })}
      </div>
    </div>
    <div className="lp-options">
      {keys(places).map(id => {
        const [icon, name] = places[id]
        const diesel = configError({ ...train.config, route: routes[id] })
        return <button key={id} className={'lp-card ' + id} aria-pressed={place === id}
          onClick={() => change({ ...build, place: id, engine: diesel ? 'WDP4D' : engine },
            name + (diesel ? '! No wires here. Let’s take the WDP-4D diesel!' : '!'))}>
          {icon} <b>{name}</b></button>
      })}
    </div>
    <div className="lp-yard" ref={yard}>
      <strong>{count}</strong>
      <div><div className="lp-dots" aria-hidden="true">{'●'.repeat(count)}</div>
        <div className="lp-track" aria-label="Train">
          {fixed ? Array.from({ length: fixed }, (_, i) => <span key={i}>🚄</span>) : <>
            <span>🚂</span>{cars.map((c, i) => <span key={i} aria-label={stock[c][1]}>{stock[c][0]}</span>)}
            <span aria-label="SLR">🔒</span>
          </>}
        </div>
      </div>
      <button aria-label="Guard" onClick={() => { signal(wave + 1); whistle(); say('Green flag! All aboard!') }}>
        👮<em key={wave} className={wave ? 'lp-wave' : ''}>⚑</em>
      </button>
    </div>
    <div className="lp-options">
      {fixed ? (['VB8', 'VB16', 'VB20'] as const).map(id =>
        <button key={id} aria-pressed={engine === id} onClick={() =>
          change({ ...build, engine: id }, 'Vande Bharat! ' + engines[id].cars + ' cars!')}>
          🚄 {engines[id].cars}</button>) :
        keys(stock).map(kind => <button key={kind} style={{ touchAction: 'none' }}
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
          {stock[kind][0]} <b>{stock[kind][1]}</b></button>)}
    </div>
    <Preview train={train}/>
  </section>
}
