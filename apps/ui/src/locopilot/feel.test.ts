// @vitest-environment node
import * as T from 'three'
import { expect, it } from 'vitest'
import { routes, yardRoutes, type Config } from './data'
import { feel, effects, speedMark } from './feel'
import { hz, Train } from './physics'
import { Quality } from './render'
import { initialInput, Run } from './run'
import { buildScene } from './scene'
import { renderLoop, voices } from './sound'
import { crossings, hornTargets, hornZone, whistleBoard } from './trackside'
import { hourAt, makePlan, weatherAt, weatherName, wiperRate, type Plan } from './weather'
import { run as whatIf } from './whatif'

const express:Config={engine:'WAP7',coaches:[...Array(12).fill('ac3'),'slr'],route:routes.plains}
const vande:Config={engine:'VB16',coaches:[],route:routes.plains}
const diesel:Config={...express,engine:'WDP4D'}

function times(config:Config,boost:number,auto=true) {
  const run=new Run(config,boost)
  run.change({...initialInput,flag:true,auto,notch:8})
  let sixty=0
  while(run.train.ticks<400*hz&&!run.done) {
    run.step()
    const kmh=run.train.cars[0].v*3.6
    if(kmh>=60) sixty||=run.train.ticks/hz
    if(kmh>=100) return {sixty,hundred:run.train.ticks/hz}
  }
  return {sixty,hundred:Infinity}
}

it('reaches the kid boost targets on Plains in Auto and with the levers',()=>{
  const wap=times(express,feel.kidBoost),vb=times(vande,feel.kidBoost),levers=times(express,feel.kidBoost,false)
  console.log({wap,vb,levers,diesel:times(diesel,feel.kidBoost),
    wapRealPlains:times(express,1),vbRealPlains:times(vande,1),dieselRealPlains:times(diesel,1)})
  for(const config of [express,vande,diesel]) {
    // Full notch with no signal ahead.
    const train=new Train({...config,route:[{...routes.plains[0],length:20000}]})
    let sixty=0
    while(train.cars[0].v*3.6<100) {
      train.step({notch:8,brake:0,sand:true})
      if(train.cars[0].v*3.6>=60) sixty||=train.ticks/hz
    }
    console.log(config.engine,'real engine, clear line',{sixty,hundred:train.ticks/hz})
  }
  for(const result of [wap,levers]) {
    expect(result.sixty).toBeLessThanOrEqual(7)
    expect(result.hundred).toBeLessThanOrEqual(13)
  }
  expect(vb.hundred).toBeLessThan(wap.hundred*.9)
  // A tenth less boost misses the target, so the value stays the smallest that works.
  expect(times(express,feel.kidBoost-.1).hundred).toBeGreaterThan(13)
})

it('applies full notch on the first physics step',()=>{
  expect(new Train(express).step({notch:8,brake:0}).notch).toBe(8)
})

it('keeps What-if on the real engine and dry weather',()=>{
  const train=new Train(express)
  expect([train.boost,train.rain]).toEqual([1,0])
  const boosted=new Run(express,feel.kidBoost)
  boosted.change({...initialInput,flag:true})
  while(!boosted.done) boosted.step()
  expect(whatIf(express).seconds).toBeGreaterThan(boosted.train.ticks/hz+30)
})

it('finishes every route with boost, and heavy ghat trains still call helpers',()=>{
  for(const [place,route] of Object.entries(yardRoutes)) {
    const engine=route[0].standard?'E5':place==='desert'?'WDP4D':'WAP7'
    const run=new Run({engine,route,middle:6,coaches:engine==='E5'?[]:Array(24).fill('ac3')},feel.kidBoost)
    run.change({...initialInput,flag:true})
    for(let i=0;i<2400*hz&&!run.done;i++) run.step()
    const {record}=run.frame()
    expect(Math.abs(record!.metrics.stopError),place).toBeLessThan(2)
    if(place==='kasara') expect(record!.metrics.stalled).toBe(true)
  }
})

it('slips on wet rails without sand',()=>{
  function slipping(weather:'clear'|'rain') {
    const run=new Run(express,feel.kidBoost,makePlan({time:'day',weather}))
    run.change({...initialInput,flag:true,auto:false,notch:8})
    for(let i=0;i<5*hz;i++) run.step()
    return run.slipping
  }
  expect(slipping('clear')).toBe(0)
  expect(slipping('rain')).toBeGreaterThan(0)
})

it('runs one day in eight minutes and blends weather over 60 to 90 seconds',()=>{
  let seed=7
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const plan=makePlan({time:'changing',weather:'surprise'},{},random)
  expect(hourAt(plan,480)).toBeCloseTo(plan.hour)
  expect(hourAt(plan,120)).toBeCloseTo((plan.hour+6)%24)
  for(const [i,step] of plan.steps.entries()) if(i) {
    expect(step.over).toBeGreaterThanOrEqual(60)
    expect(step.over).toBeLessThanOrEqual(90)
    expect(step.weather).not.toBe(plan.steps[i-1].weather)
  }
  for(let t=0;t<1800;t+=.5) {
    const a=weatherAt(plan,t),b=weatherAt(plan,t+.5)
    for(const key of ['cloud','rain','fog'] as const) expect(Math.abs(a[key]-b[key])).toBeLessThan(.02)
  }
  const fixed=makePlan({time:'night',weather:'fog'})
  expect(hourAt(fixed,999)).toBe(fixed.hour)
  expect(weatherName(fixed,999)).toBe('fog')
})

it('puts horn zones and boards before every crossing and tunnel',()=>{
  const train=new Train({...express,route:routes.kasara})
  const targets=hornTargets(train)
  expect(targets.filter(t=>t.kind==='tunnel')).toHaveLength(7)
  expect(crossings(train).length).toBeGreaterThanOrEqual(1)
  expect(crossings(new Train(express)).length).toBeGreaterThan(2)
  for(const target of targets) {
    expect(whistleBoard(target)).toBeLessThan(target.x)
    expect(hornZone(targets,target.x-1)).toBe(target)
  }
  expect(crossings(new Train({engine:'E5',middle:2,coaches:[],route:yardRoutes.hsr}))).toEqual([])
})

it('makes animals, birds and people react only within earshot ahead',()=>{
  const {life}=buildScene(new Train(express))
  expect(new Set(life.actors.map(a=>a.kind))).toEqual(new Set(['bird','cow','goat','lady','man','guard']))
  life.horn(0,10)
  const heard=life.actors.filter(a=>a.react<Infinity)
  expect(heard.map(a=>a.kind)).toContain('guard')
  expect(heard.every(a=>a.x<=feel.hornReach)).toBe(true)
})

it('gives each engine family its own loop and raises pitch with notch and speed',()=>{
  const loops=(['WAP7','WDP4D','VB16'] as const).map(id=>JSON.stringify(voices[id].drive))
  expect(new Set(loops).size).toBe(3)
  for(const voice of Object.values(voices))
    expect(voice.driveRate(100,8)).toBeGreaterThan(voice.driveRate(0,1))
  const data=renderLoop(voices.WAP7.drive,8000,()=>.5)
  expect(data.reduce((peak,v)=>Math.max(peak,Math.abs(v)),0)).toBeCloseTo(1)
})

it('drops effects one at a time and marks each speed once',()=>{
  expect(Object.values(effects())).not.toContain(false)
  expect([speedMark(49,51),speedMark(51,60),speedMark(99,100),speedMark(40,155)]).toEqual([50,undefined,100,150])
  const quality=new Quality(2)
  let time=0
  function windowOf(ms:number) { for(let i=0;i<46;i++) quality.sample(time+=ms) }
  windowOf(16.7)
  expect(quality.effects.blur).toBe(true)
  windowOf(25)
  expect(quality.effects).toMatchObject({blur:false,fov:true})
  for(let i=0;i<30;i++) windowOf(16.7)
  expect(quality.effects.blur).toBe(true)
})

it('lurches the cab forward at the start and settles again',()=>{
  const world=buildScene(new Train(express)),still=new Run(express).frame(),off={...still,speed:1}
  const u={...initialInput,camera:0}
  const along=(time:number,frame=off)=>{
    world.update(frame,frame,0,u,time,0)
    return -world.camera.position.z
  }
  const rest=along(10,still)
  along(10.1)
  const lurch=along(10.3)-rest
  expect(lurch).toBeGreaterThan(.05)
  expect(lurch).toBeLessThan(.2)
  expect(Math.abs(along(14)-rest)).toBeLessThan(.01)
})

it('lights the headlight, cab, signals and station as the sun goes down',()=>{
  function lights(hour:number) {
    const plan:Plan={hour,moving:false,steps:[{at:0,over:0,weather:'clear'}]}
    const world=buildScene(new Train(express),0,false,plan),frame=new Run(express).frame()
    world.update(frame,frame,0,{...initialInput,camera:1},1,0)
    let headlight=0,signal=0
    world.scene.traverse(o=>{
      if(o instanceof T.SpotLight) headlight=o.intensity
      if(o instanceof T.Mesh&&o.geometry instanceof T.SphereGeometry) signal=Math.max(signal,o.scale.x)
    })
    return {headlight,signal,platform:world.materials.get(0xc7bba5)!.emissiveIntensity,
      lamps:world.materials.get(0xfff3cf)!.emissiveIntensity,
      cab:(world.stock.materials[1] as T.MeshStandardMaterial).emissiveIntensity}
  }
  const day=lights(12),dusk=lights(18.6),night=lights(22)
  for(const key of ['headlight','signal','platform','lamps','cab'] as const) {
    expect(dusk[key],key).toBeGreaterThan(day[key])
    expect(night[key],key).toBeGreaterThan(dusk[key])
  }
  expect([day.platform,day.lamps,day.cab]).toEqual([0,0,0])
})

it('parks the wipers in the dry and speeds them up with the rain',()=>{
  expect([0,.2,.25].map(wiperRate)).toEqual([0,0,0])
  expect([.3,.5,.75,1].map(wiperRate)).toEqual([.75,1,1.25,1.5])
})
