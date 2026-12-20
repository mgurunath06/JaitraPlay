// @vitest-environment node
import { expect, test } from 'vitest'
import { aspect, occupied, traffic } from './corridor'
import { yardRoutes } from './data'
import { hz } from './physics'
import { Run, initialInput } from './run'
import { buildScene } from './scene'

test('four aspects advance as the rear clears each block',()=>{
  expect([1000,1500,2000,2500].map(rear=>aspect(1000,rear)))
    .toEqual(['red','yellow','double yellow','green'])
})

for(const auto of [true,false]) {
  test('occupied block holds '+(auto?'auto':'full lever power'),()=>{
    const run=new Run({route:yardRoutes.plains,engine:'VB8',coaches:[]})
    run.change({...initialInput,flag:true,auto,notch:8})
    let warned=false
    while(run.train.ticks<94*hz) {
      run.step()
      if(run.train.ticks%hz===0) warned ||= !!run.frame().warning
    }
    const lead=run.train.cars[0]
    expect(lead.x).toBeGreaterThan(930)
    expect(lead.x).toBeLessThan(1000)
    expect(lead.v).toBeLessThan(.1)
    if(!auto) expect(warned).toBe(true)
    while(run.train.ticks<140*hz) run.step()
    expect(lead.x).toBeGreaterThan(1000)
  })
}

for(const [name,route] of Object.entries(yardRoutes)) {
  test(name+' clears every block within the posted limit',()=>{
    const engine=route[0].standard?'E5':name==='speed'?'VBS':name==='desert'?'WDP4D':'WAP7'
    const run=new Run({route,engine,coaches:route[0].standard||name==='speed'?[]:['chair','slr']})
    if(route[0].standard||name==='speed') {
      const world=buildScene(run.train)
      world.update(run.frame(),run.frame(),0,run.input,0,0)
    }
    run.change({...initialInput,flag:true})
    const t=run.train,lead=t.cars[0]
    let excess=0, clearance=Infinity
    while(!run.done&&t.ticks<1200*hz) {
      run.step()
      excess=Math.max(excess,lead.v*3.6-route[lead.segment].limit)
      if(name==='plains') {
        const rear=occupied(t.ticks/hz)
        clearance=Math.min(clearance,Math.floor(rear/500)*500-lead.x)
        if(t.ticks%hz===0) {
          const lanes=traffic('Plains',t.ticks/hz).map(service=>service.lane)
          expect(new Set(lanes).size).toBe(lanes.length)
        }
      }
    }
    expect(run.done).toBe(true)
    expect(clearance).toBeGreaterThan(0)
    expect(excess).toBe(0)
  })
}

test('parallel traffic faces the direction it moves on each line',()=>{
  for(const place of ['Plains','Igatpuri','Ahmedabad']) {
    const before=traffic(place,120)
    const after=traffic(place,121)
    for(let i=0;i<before.length;i++) {
      expect(after[i].lane).toBe(before[i].lane)
      expect(Math.sign(after[i].rear-before[i].rear)).toBe(before[i].direction)
    }
  }
})
