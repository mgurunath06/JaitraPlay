// @vitest-environment node
import { expect, test } from 'vitest'
import { configError, kashmir as route, routesByEngine } from './data'
import { hz } from './physics'
import { Run, initialInput } from './run'
import { buildScene } from './scene'
import { makePlan } from './weather'

test('Kashmir landmarks and passenger pairings',()=>{
  expect(route.filter(s=>s.bridge).map(s=>s.region)).toEqual(['Anji Khad','Chenab'])
  expect(route.filter(s=>s.tunnel)).toHaveLength(6)
  expect(route.find(s=>s.region==='Pir Panjal')).toMatchObject({tunnel:true,length:2200})
  expect(route.flatMap(s=>s.station?[s.station]:[])).toEqual(['Katra','Reasi','Banihal','Qazigund','Srinagar'])
  expect(Object.entries(routesByEngine).filter(([,ids])=>ids.includes('kashmir')).map(([id])=>id))
    .toEqual(['WDP4D','VB','VB8','VB16','VB20'])
  expect(configError({route,engine:'WDP4D',coaches:['coal','slr']})).toBeTruthy()
})

test.each(['VB','WDP4D'] as const)('%s reaches Srinagar in snow',engine=>{
  const plan=makePlan({time:'day',weather:'snow'})
  const run=new Run({route,engine,middle:6,coaches:engine==='VB'?[]:['chair','ac3','slr']},1,plan)
  const world=buildScene(run.train,0,true,plan)
  run.change({...initialInput,flag:true,camera:2})
  let stations=0
  const seen=new Set<string>()
  while(!run.done&&run.train.ticks<1500*hz) {
    run.step()
    if(run.train.events.includes('station')) stations++
    const region=route[run.train.cars[0].segment].region
    if(region&&!seen.has(region)) {
      seen.add(region)
      const frame=run.frame()
      world.update(frame,frame,0,run.input,frame.seconds,0)
    }
  }
  expect(run.train.rain).toBe(1)
  expect(run.done).toBe(true)
  expect(stations).toBe(5)
})
