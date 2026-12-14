// @vitest-environment node
import { climb } from './ghatFixture'
import { expect, test } from 'vitest'
import { routes } from './data'
import { compare } from './whatif'
import { atTime } from './trace'

test('Kasara lessons from rest', () => {
  for (const [engine,count,wet,expected] of [
    ['WAP7',24,false,'4 fewer coaches'], ['WAP7',12,false,'(with banker)'], ['VB16',0,false,'(with banker)'],
    ['WDP4D',24,false,'(VB8)'], ['WDP4D',24,true,'(VB8)'],
  ] as const) {
    const { lesson, results } = compare({ engine, coaches: [...Array(count).fill('sleeper'),'slr'],
      route: climb.map(s => ({...s,wet})) })
    expect(lesson).toContain(expected)
    expect(results.length).toBeGreaterThanOrEqual(4)
  }
}, 20000)

test('shared replay clock follows physics to one frame and holds at the end', () => {
  const {results} = compare({engine:'WAP7',coaches:['chair','slr'],route:routes.plains})
  for (const r of results) {
    expect(Math.abs((r.trace.positions.length-1)/30-r.seconds)).toBeLessThan(1/30)
    expect(atTime(r.trace,50).x).toBe(r.trace.positions[1500])
    expect(atTime(r.trace,999).x).toBe(r.trace.positions.at(-1))
  }
})
