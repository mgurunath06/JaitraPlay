import { configError, engines, type Config } from './data'
import { Driver } from './driver'
import { Train, hz } from './physics'

export function run(config: Config) {
  const train = new Train(config)
  const driver = new Driver()
  let top = 0
  let slips = 0
  while (!driver.done && train.ticks < 3600 * hz) {
    if (train.ticks % 12 === 0) driver.update(train)
    train.step(driver.controls)
    if (train.slip) slips++
    top = Math.max(top, train.cars[0].v)
    if (train.stalled && train.banker === 'none') break
  }
  return { completed: driver.done, seconds: train.ticks / hz, neededBanker: train.stalled,
    topKmh: top * 3.6, slipSeconds: slips / hz, kWh: train.energy - train.regen }
}

export function compare(config: Config) {
  const results = [{ label: 'original', ...run(config) }]
  function add(label: string, change: Partial<Config>) {
    const variant = { ...config, ...change }
    if (!configError(variant)) results.push({ label, ...run(variant) })
  }
  for (const engine of ['WAP7', 'WDP4D', 'VB8', 'VB16'] as const)
    if (engine !== config.engine) add(engine, { engine })
  if (!engines[config.engine].cars) {
    const coaches = config.coaches.filter(c => c !== 'slr')
    const vans = config.coaches.filter(c => c === 'slr')
    for (const count of [4, 8])
      if (coaches.length >= count) add('-' + count, { coaches: [...coaches.slice(0, -count), ...vans] })
    add('+4', { coaches: [...coaches, ...Array(4).fill(coaches[0] ?? 'sleeper'), ...vans] })
  }
  add('with banker', { banker: 'paired' })
  add('without banker', { banker: 'off' })
  const base = results[0]
  const lighter = results.find(r => r.label.startsWith('-') && r.completed && !r.neededBanker)
  const fastest = results.filter(r => r.completed).sort((a, b) => a.seconds - b.seconds)[0]
  let lesson = 'Your train made the quickest trip!'
  if (!fastest) lesson = 'Try a lighter train for this climb.'
  else if (base.neededBanker && lighter)
    lesson = `With ${lighter.label.slice(1)} fewer coaches you climbed without help!`
  else if (fastest !== base)
    lesson = `Quickest trip (${fastest.label}) took ${Math.round(fastest.seconds)} seconds!`
  return { results, lesson }
}
