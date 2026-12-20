// @vitest-environment node
import { climb } from './ghatFixture'
import { expect, test } from 'vitest'
import { goodsRake, allRoutes, configError, routeId, routesByEngine, guideways, yardRoutes, routes, track, type Config } from './data'
import { Train, hz } from './physics'
import { run, compare } from './whatif'

function config(engine: Config['engine'], count = 24, route = climb): Config {
  return { engine, coaches: [...Array(count).fill('sleeper'), 'slr'], route }
}
const full = { notch: 8, brake: 0, sand: true }

test('climb from rest with the whole consist on the grade', () => {
  for (const [engine, count, wet, stalls] of [
    ['WAP7', 24, false, true], ['WAP7', 12, false, false], ['VB16', 0, false, false],
    ['WDP4D', 24, false, false], ['WDP4D', 24, true, true],
  ] as const) {
    const c = config(engine, count)
    c.route = c.route.map(s => ({ ...s, wet }))
    const t = new Train(c)
    let coupled = 0
    let slip = false
    while (t.ticks < 900 * hz && t.cars[0].x < 2999.5) {
      t.step(full)
      slip ||= t.slip
      if (t.events.includes('coupled')) coupled = t.ticks / hz
    }
    console.log(engine, count, wet, coupled, t.ticks / hz, t.cars[0].v * 3.6, t.cars[0].x)
    expect.soft(t.stalled).toBe(stalls)
    expect.soft(t.banker).toBe(stalls ? 'detached' : 'none')
    expect.soft(t.cars[0].x).toBeGreaterThanOrEqual(2999.5)
    if (wet) expect(slip).toBe(true)
  }
})

test('level acceleration', () => {
  function seconds(engine: Config['engine']) {
    const t = new Train(config(engine, 24, [track(10000, 160)]))
    while (t.cars[0].v * 3.6 < 100 && t.ticks < 400 * hz) t.step(full)
    expect(t.ticks).toBeLessThan(400 * hz)
    return t.ticks / hz
  }
  const vb = seconds('VB16')
  const wap = seconds('WAP7')
  console.log({ vb, wap })
  expect(vb).toBeGreaterThanOrEqual(45)
  expect(vb).toBeLessThanOrEqual(60)
  expect(wap).toBeGreaterThan(vb)
})

test('brake holds, deterministic replay, OHE and guardian', () => {
  expect(() => new Train(config('VB8', 0, routes.desert))).not.toThrow()
  expect(() => new Train(config('WAP7', 0, routes.desert))).toThrow()
  const a = new Train(config('WAP7'))
  const b = new Train(config('WAP7'))
  for (let i = 0; i < hz * 60; i++) a.step({ notch: 0, brake: 1 })
  expect(Math.abs(a.cars[0].x)).toBeLessThan(0.01)
  const replay = new Train(config('WAP7'))
  for (let i = 0; i < hz * 30; i++) { b.step(full); replay.step(full) }
  expect(b).toEqual(replay)
  const t = new Train(config('VB8', 0, [track(5000, 45)]))
  let max = 0
  for (let i = 0; i < hz * 100; i++) max = Math.max(max, t.step(full).cars[0].v * 3.6)
  expect(max).toBeGreaterThan(53)
  expect(max).toBeLessThan(55)
  expect(t.regen).toBeGreaterThan(0)
})

test('900 seconds with 27 vehicles', () => {
  const t = new Train(config('WAP7', 25, [track(50000, 140)]))
  expect(t.cars).toHaveLength(27)
  const start = performance.now()
  for (let i = 0; i < 900 * hz; i++) t.step(full)
  const ms = performance.now() - start
  console.log({ ms })
  expect(ms).toBeLessThan(60)
})

test('LP-01 auto trips and alternatives on the original benchmark distances', () => {
  for (const route of Object.values({ ...routes, kasara: [track(1000,80), ...climb] })) {
    const start = performance.now()
    const { results } = compare(config(route === routes.desert ? 'WDP4D' : 'WAP7', 24, route))
    const ms = performance.now() - start
    console.log(route.at(-1)?.station, ms, results.map(r => r.label + ' ' + Math.round(r.seconds)))
    expect.soft(ms).toBeLessThan(300)
    expect.soft(results.every(r => r.completed || r.label === 'without banker' && r.neededBanker)).toBe(true)
  }
})

test('auto trips and alternatives on the full Kasara alignment', () => {
  const start = performance.now()
  const { results } = compare(config('WAP7', 24, routes.kasara))
  console.log('Full Kasara comparison ms', performance.now() - start)
  expect(results.every(r => r.completed || r.label === 'without banker' && r.neededBanker)).toBe(true)
})

test('two locomotives contribute individually and respect the slower limit', () => {
  const t = new Train({ engine: 'WAP7HS', second: 'WDP4D', coaches: ['tank', 'slr'], route: routes.plains })
  expect(t.cars.map(c => c.power)).toEqual([4740, 3360, 0, 0])
  expect(t.engine.limit).toBe(135)
  expect(() => new Train({ ...t.config, coaches: ['slr', 'coal'] })).toThrow()
})

test('modular cars alternate motors and cannot cross gauges or mix families', () => {
  for (const engine of ['VB', 'VBS', 'E5'] as const) {
    const route = engine === 'E5' ? yardRoutes.hsr : yardRoutes.speed
    const t = new Train({ engine, coaches: [], route, middle: 1 })
    const longer = new Train({ ...t.config, middle: 3 })
    expect(longer.cars.map(c => !!c.power)).toEqual([true,false,true,false,true])
    expect(longer.engine.mass).toBeGreaterThan(t.engine.mass)
    expect(longer.engine.power).toBeGreaterThan(t.engine.power)
    expect(() => new Train({ ...t.config, coaches: ['chair'] })).toThrow()
    expect(() => new Train({ ...t.config, route: engine === 'E5' ? routes.plains : yardRoutes.hsr })).toThrow()
  }
  expect(() => new Train({ engine: 'E5', coaches: [], route: yardRoutes.hsr, middle: 15 })).toThrow()
})

test('speed track and high-speed line reach service and trial speeds', () => {
  for (const [engine, trial, speed] of [['VB',false,160], ['VBS',false,200], ['E5',false,320], ['E5',true,330]] as const) {
    for (const middle of [0, 14]) {
      const trip = run({ engine, trial, middle, coaches: [], route: engine === 'E5' ? yardRoutes.hsr : yardRoutes.speed })
      expect(trip.completed).toBe(true)
      expect(trip.topKmh).toBeCloseTo(speed, 0)
    }
  }
})

test('Bharat Maglev uses only the guideway and ignores wheel adhesion', () => {
  const config: Config = { engine: 'L0', middle: 5, coaches: [], route: guideways.pamban }
  for (const change of [{ route: routes.plains }, { middle: 6 }, { engine: 'VB' as const }, { coaches: ['chair' as const] }])
    expect(() => new Train({ ...config, ...change })).toThrow()
  for (const middle of [5, 10, 14]) {
    const train = new Train({ ...config, middle })
    train.rain = 1
    train.boost = 6.3
    train.step({ ...full, sand: false })
    expect(train.cars).toHaveLength(middle + 2)
    expect(train.slip).toBe(false)
    expect(train.cars.every(c => c.te > 0)).toBe(true)
  }
  const comparison = compare(config)
  expect(comparison.results).toHaveLength(3)
  expect(comparison.results.every(r => r.completed && !r.slipSeconds)).toBe(true)
  expect(comparison.results[0].topKmh).toBeCloseTo(500, 0)
  expect(comparison.results.every(r => r.config.engine === 'L0')).toBe(true)
  expect(run({ ...config, route: guideways.cape }).completed).toBe(true)
})

test('pairings cover every route and respect gauge and wires', () => {
  expect(new Set(Object.values(routesByEngine).flat())).toEqual(new Set(Object.keys(allRoutes)))
  for (const engine of Object.keys(routesByEngine) as Config['engine'][]) {
    const ids = routesByEngine[engine]
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBeGreaterThanOrEqual(2)
    for (const id of ids) {
      const route = allRoutes[id]
      expect(routeId(structuredClone(route))).toBe(id)
      const coaches: Config['coaches'] = route[0].goods ? [...goodsRake(20,id==='barakGoods'),'slr'] : []
      expect(configError({ engine, route, coaches })).toBeUndefined()
    }
  }
})

test.each(['delhi', 'bangalore'] as const)('auto completes %s at maglev speed', id => {
  const trip = run({ engine: 'L0', route: guideways[id], coaches: [] })
  expect(trip.completed).toBe(true)
  expect(trip.topKmh).toBeGreaterThan(499)
})
