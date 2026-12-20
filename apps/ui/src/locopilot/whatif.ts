import { goodsEngines, configError, routeId, routesByEngine, ratings, engines, type Config } from './data'
import { Driver } from './driver'
import { Train, hz } from './physics'
import { newTrace, sample, type Trace } from './trace'

export type Trip = { seconds: number, topKmh: number, neededBanker: boolean,
  completed: boolean, slipSeconds: number, kWh: number, boosted?: boolean, trace: Trace }

export function run(config: Config): Trip {
  const train = new Train(config)
  const driver = new Driver()
  const trace = newTrace(config.banker === 'paired')
  let top = 0
  let slips = 0
  while (!driver.done && train.ticks < 3600 * hz) {
    if (train.ticks % 12 === 0) driver.update(train)
    train.step(driver.controls)
    sample(trace, train)
    if (train.slip) slips++
    top = Math.max(top, train.cars[0].v)
    if (train.stalled && train.banker === 'none') break
  }
  return { completed: driver.done, seconds: train.ticks / hz, neededBanker: train.stalled,
    topKmh: top * 3.6, slipSeconds: slips / hz, kWh: train.energy - train.regen, trace }
}

export type Comparison = { results: (Trip & {label:string,config:Config})[], lesson:string }

export function compare(config: Config, actual?: Trip, progress?:(value:Comparison)=>void):Comparison {
  const base = { label: 'original', config, ...(actual ?? run(config)) }
  const options: typeof base[] = []
  const place = routeId(config.route)
  function add(label: string, change: Partial<Config>) {
    const variant = { ...config, ...change }
    if (place && !routesByEngine[variant.engine].includes(place)) return
    if (!configError(variant)) {
      options.push({ label, config: variant, ...run(variant) })
      if(progress) progress(rank())
    }
  }
  const cars = config.coaches.filter(c => c !== 'slr')
  if (config.route[0].goods) {
    for (const engine of goodsEngines)
      if (engine !== config.engine) add(engine.replace(/(WAG|WDG)/,'$1-'), { engine })
    return rank()
  }
  if (config.engine === 'L0') {
    for (const middle of [5, 10, 14])
      if (middle !== (config.middle ?? 5)) add((middle + 2) + ' cars', { middle })
  } else if (config.engine === 'E5') {
    add(config.trial ? 'Service' : 'Trial', { trial: !config.trial })
    for (const middle of [2, 6, 10, 14])
      if (middle !== config.middle) add((middle + 2) + ' cars', { middle })
  } else if (config.engine === 'Freight') {
    for (const n of [10,20,40])
      if (n !== cars.length) add(n + ' wagons', { coaches: [...Array(n).fill('coal'), 'slr'] })
  } else for (const engine of ['WAP7', 'WDP4D', 'VB8', 'VB16'] as const)
    if (engine !== config.engine) add(engine, { engine, middle: undefined, second: engines[engine].cars ? undefined : config.second, coaches: engines[engine].cars ? []
      : cars.length ? config.coaches : [...Array(Math.min(24, ratings(config).cars)).fill('chair'), 'slr'] })
  if (config.engine !== 'Freight' && !engines[config.engine].cars) {
    for (const delta of [-4, -8, 4, 8, 12]) {
      const count = cars.length + delta
      if (count < 1 || count > 24) continue
      add(delta > 0 ? '+' + delta : String(delta), { coaches: [
        ...cars.slice(0, count), ...Array(Math.max(0, delta)).fill(cars[0] ?? 'sleeper'), 'slr'] })
    }
  }
  const hill = config.route.some(s => s.summit)
  if (hill && config.banker !== 'paired') add('with banker', { banker: 'paired' })
  if (hill && config.engine !== 'Freight' && (base.neededBanker || config.banker === 'paired')) add('without banker', { banker: 'off' })
  if (config.engine !== 'Freight' && options.length < 3) add('-12', { coaches: [...cars.slice(0, -12), 'slr'] })

  return rank()

  function rank() {
    const lighter = options.find(r => r.label.startsWith('-') && r.completed && !isFinite(r.trace.joined))
    const fastest = [base, ...options].filter(r => r.completed).sort((a,b) => a.seconds-b.seconds)[0]
    const results = [base]
    for (const r of [base.neededBanker && lighter, fastest, ...options.filter(o => o.label.includes('banker')), ...options])
      if (r && !results.includes(r) && results.length < 5) results.push(r)
    let lesson = 'Your train made the quickest trip!'
    if (!fastest) lesson = 'Try a lighter train for this climb.'
    else if (base.neededBanker && lighter)
      lesson = `With ${lighter.label.slice(1)} fewer coaches you climbed without help!`
    else if (fastest !== base)
      lesson = `Quickest trip (${fastest.label}) took ${Math.round(fastest.seconds)} seconds!`
    if (config.engine === 'Steam')
      lesson = 'Steam starts slowly because it pulls with only 135 kN and carries a heavy tender. ' + lesson
    return { results, lesson }
  }
}
