// @vitest-environment node
import { expect, test } from 'vitest'
import { allRoutes, goodsRake, configError } from './data'
import { hz } from './physics'
import { Run, initialInput } from './run'
import { buildScene } from './scene'

test.each([
  ['assam','VB'], ['assam','WAP7'], ['barak','WDP4D'], ['barakGoods','WDG4'],
] as const)('%s completes with %s',(place,engine)=>{
  const route=allRoutes[place]
  const config={route,engine,middle:6,coaches:engine==='VB'?[]:
    [...(engine==='WDG4'?goodsRake(20,true):['chair','ac3'] as const),'slr' as const]}
  expect(configError(config)).toBeUndefined()
  const run=new Run(config,1)
  const world=buildScene(run.train,0,true)
  run.change({...initialInput,flag:true})
  let segment=-1, stops=0
  while(!run.done&&run.train.ticks<1800*hz) {
    run.step()
    if(run.train.events.includes('station')) stops++
    if(segment!==run.train.cars[0].segment) {
      segment=run.train.cars[0].segment
      const frame=run.frame()
      world.update(frame,frame,0,run.input,frame.seconds,0)
    }
  }
  expect(run.done).toBe(true)
  expect(stops).toBe(route.filter(s=>s.station).length)
})

test('Barak freight excludes container rakes',()=>{
  expect(configError({engine:'WDG4',route:allRoutes.barakGoods,
    coaches:[...goodsRake(20,false),'slr']})).toBeTruthy()
})
