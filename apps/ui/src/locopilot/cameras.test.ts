// @vitest-environment node
import { expect, it } from 'vitest'
import { cameraCycle, clipGuard } from './cameras'
import { track } from './data'
import { Train } from './physics'
import { initialInput, Run } from './run'
import { buildScene } from './scene'

const route=[track(1000,100),track(100,90,{tunnel:true,radius:350,grade:.023}),track(1200,100,{station:'End'})]

const guideway=route.map(s=>({...s,guideway:'Chennai'}))

it('counts coaches after both engines and includes an even final van once',()=>{
  const train=new Train({engine:'WAP7',second:'WAP7',route,coaches:['chair','chair','chair','chair','chair','slr']})
  const views=cameraCycle(train)
  expect(views.map(v=>v.camera)).toEqual([0,1,-4,-6,-7])
  expect(views[3].line).toBe('Coach 5!')
  expect(views.at(-1)?.line).toBe('Brake van!')
})

it('counts fixed-set cars from the nose and handles short steam and coal trains',()=>{
  const modes=(train:Train)=>cameraCycle(train).map(v=>v.camera)
  expect(modes(new Train({engine:'L0',middle:10,route:guideway,coaches:[]}))).toEqual([0,1,-2,-4,-6,-8,-10,-11])
  expect(modes(new Train({engine:'Steam',route,coaches:[]}))).toEqual([0,1])
  expect(modes(new Train({engine:'WAG9',route,coaches:['coal','coal']}))).toEqual([0,1,-2])
})

it('pulls inside platform roofs, bridge pylons and portals with a gradual approach',()=>{
  const limit=clipGuard(new Train({engine:'Steam',coaches:[],route:[...route,track(600,100,{bridge:true}),track(900,100)]}))
  for(const eye of [0,200,996,1050,1105,2500,3500]) expect(limit(eye)).toBeLessThan(2.5)
  expect(limit(870)).toBeGreaterThan(limit(995))
  expect(limit(870)).toBeLessThan(limit(700))
})

it('eases to the interpolated rear car on a curved grade while the engine is outside',()=>{
  const run=new Run({engine:'L0',route:guideway,coaches:[]})
  const world=buildScene(run.train)
  const a=run.frame(),b=run.frame()
  a.x=a.x.map(x=>x+1200)
  b.x=b.x.map(x=>x+1204)
  const draw=(camera:number,time:number)=>{
    world.update(a,b,.5,{...initialInput,camera},time,0)
    return world.camera.position.clone()
  }
  const start=draw(1,0)
  expect(draw(-6,1).distanceTo(start)).toBeLessThan(.001)
  const mid=draw(-6,1.3)
  const end=draw(-6,1.61)
  expect(mid.distanceTo(start)).toBeGreaterThan(50)
  expect(mid.distanceTo(end)).toBeGreaterThan(50)
  const pose=world.at(a.x[6]+2-17.77)
  const local=end.sub(pose.p).applyQuaternion(pose.q.invert())
  expect(local.x).toBeCloseTo(2.15)
  expect(local.y).toBeCloseTo(4.4)
  expect(local.z).toBeCloseTo(0)
})
