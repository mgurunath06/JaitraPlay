import { expect, it } from 'vitest'
import { routes, type Config } from './data'
import { Train, hz } from './physics'
import { compare, run } from './whatif'
import { prototypeFor } from './stock'

function freight(n: number): Config {
  return { engine: 'Freight', coaches: [...Array(n).fill('coal'), 'slr'], route: routes.plains }
}

it('uses real steam ratings off wire and explains the slow start', () => {
  const config: Config = { engine: 'Steam', route: routes.desert, coaches: ['chair','slr'] }
  const result = compare(config)
  expect(result.lesson).toContain('135 kN')
  expect(result.results[0].completed).toBe(true)
  expect(result.results[0].seconds).toBeGreaterThan(run({...config, engine:'WDP4D'}).seconds)
})

it('starts more slowly and stops farther with forty wagons', () => {
  function travel(n: number, braking: boolean, boost=1) {
    const train = new Train(freight(n))
    train.boost = boost
    if (braking) for (const car of train.cars) car.v = 15
    for (let i=0;i<40*hz;i++) train.step({ notch: braking?0:8, brake: braking?1:0, sand:true })
    return train.cars[0].x
  }
  expect(travel(40,false)).toBeLessThan(travel(10,false))
  expect(travel(40,true)).toBeGreaterThan(travel(10,true))
  expect(travel(40,false,2)).toBeGreaterThan(travel(40,false))
})

it('needs helpers on Kasara with a full load', () => {
  const config = {...freight(40), route: routes.kasara}
  expect(run({...config, banker:'off'}).completed).toBe(false)
  expect(run(config).completed).toBe(true)
})

it('builds all original models at each detail level', () => {
  for (const kind of ['Steam','BOXN','brakeVan']) for (const level of [0,1,2]) {
    const [body] = prototypeFor(kind,level)
    expect(body?.attributes.position.count).toBeGreaterThan(0)
  }
})
