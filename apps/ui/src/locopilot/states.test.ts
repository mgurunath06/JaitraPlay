// @vitest-environment node
import { expect, test } from 'vitest'
import { allRoutes, goodsRake, routesByEngine, type Config, type RouteId } from './data'
import { hz } from './physics'
import { Run, initialInput } from './run'
import { buildScene } from './scene'

const states: RouteId[]=['kerala','sakleshpur','ghatGoods','mysuru','andhra','vizagGoods','desert']
for(const engine of Object.keys(routesByEngine) as Config['engine'][]) {
  for(const id of states.filter(id=>routesByEngine[engine].includes(id))) {
    test(id+' loads and completes with '+engine,()=>{
      const route=allRoutes[id]
      const coaches:Config['coaches']=engine.startsWith('VB')?[]:route[0].goods?[...goodsRake(20,false),'slr']:
        engine==='Freight'?[...Array(40).fill('coal'),'slr']:['chair','ac3','slr']
      const run=new Run({route,engine,middle:6,coaches},1)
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
  }
}
