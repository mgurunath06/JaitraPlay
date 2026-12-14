// @vitest-environment node
import { expect, test } from 'vitest'
import { routes, track, type Config } from './data'
import { Train, hz } from './physics'
import { compare } from './whatif'

function config(engine: Config['engine'], count = 24, route = routes.kasara.slice(1)): Config {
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
  expect(() => new Train(config('VB8', 0, routes.desert))).toThrow()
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

test('auto trips and alternatives', () => {
  for (const route of Object.values(routes)) {
    const start = performance.now()
    const { results } = compare(config(route === routes.desert ? 'WDP4D' : 'WAP7', 24, route))
    const ms = performance.now() - start
    console.log(route.at(-1)?.station, ms, results.map(r => r.label + ' ' + Math.round(r.seconds)))
    expect.soft(ms).toBeLessThan(300)
    expect.soft(results.every(r => r.completed || r.label === 'without banker' && r.neededBanker)).toBe(true)
  }
})
