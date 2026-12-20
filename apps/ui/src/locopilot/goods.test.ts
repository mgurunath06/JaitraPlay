// @vitest-environment node
import { Run } from './run'
import { buildScene } from './scene'
import { expect, it } from 'vitest'
import { goodsRake, goodsRoutes, configError, type Config } from './data'
import { Train, hz } from './physics'
import { compare } from './whatif'

function goods(n:number, mixed=false):Config {
  return {engine:'WAG12B',route:goodsRoutes.western,coaches:[...goodsRake(n,mixed),'slr']}
}

it('pulls both sections and accounts for grade and brake propagation',()=>{
  function distance(n:number, brake=0, grade=0) {
    const config=goods(n)
    const t=new Train({...config,route:config.route.map(s=>({...s,grade}))})
    expect(t.cars).toHaveLength(n+3)
    if(brake) for(const c of t.cars) c.v=15
    for(let i=0;i<45*hz;i++) t.step({notch:brake?0:8,brake,sand:true})
    if(brake) expect(t.cars[0].v).toBeLessThan(.01)
    return t.cars[0].x
  }
  expect(distance(90)).toBeGreaterThan(0)
  expect(distance(20)).toBeGreaterThan(distance(20,0,.005))
  expect(distance(90,1)).toBeGreaterThan(distance(20,1))
  expect(configError({...goods(20),engine:'WAP7'})).toBeTruthy()
  expect(configError({...goods(20),coaches:goodsRake(20,false)})).toBeTruthy()
})

for(const [id,route] of Object.entries(goodsRoutes))
  it('auto-drives all three engines on the same '+id+' rake',()=>{
    const config={...goods(id==='western'?45:90,id==='eastern'),route}
    const run=new Run(config)
    const world=buildScene(run.train,0,true)
    const frame=run.frame()
    world.update(frame,frame,1,run.input,1,0)
    for(const end of run.train.ends) world.preloadChunk(end-200)
    expect(world.plants.length).toBeGreaterThanOrEqual(route.length)
    const {results}=compare(config)
    expect(results).toHaveLength(3)
    for(const r of results) {
      expect(r.config.coaches).toEqual(config.coaches)
      expect(r.completed,r.config.engine).toBe(true)
      expect(r.topKmh).toBeLessThan(101)
    }
  },30000)
