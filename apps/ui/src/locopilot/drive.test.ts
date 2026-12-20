// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { mountainRoutes, guideways, yardRoutes, routes } from './data'
import { initialInput, Run } from './run'
import { hz } from './physics'
import { alignment, buildScene } from './scene'

for (const [id,engine] of [['nilgiri','Steam'],['araku','WDP4D'],['araku','Freight']] as const) {
  it('loads and auto-drives '+id+' with '+engine,()=>{
    const freight=engine==='Freight'
    const run=new Run({engine,route:mountainRoutes[id],banker:freight?'paired':'off',
      coaches:freight?[...Array(40).fill('coal'),'slr']:['chair','slr']})
    const world=buildScene(run.train)
    run.change({...initialInput,flag:true})
    for(let i=0;i<hz*1800&&!run.done;i++) {
      run.step()
      if(i%(hz*10)===0) {
        const frame=run.frame()
        world.update(frame,frame,1,run.input,1,0)
      }
    }
    expect(run.done).toBe(true)
    expect(Math.abs(run.frame().record!.metrics.stopError)).toBeLessThan(2)
    if(freight) expect(run.train.banker).toBe('detached')
  })
}

for (const [place,route] of Object.entries(routes)) {
  it('builds and drives '+place,()=>{
    const run=new Run({route,engine:place==='desert'?'WDP4D':'WAP7',coaches:['chair','slr']})
    const {scene,camera,update}=buildScene(run.train)
    expect(scene.children.length).toBeGreaterThan(20)
    const at=alignment(run.train)
    for(const end of run.train.ends) expect(at(end-.01).p.distanceTo(at(end).p)).toBeCloseTo(.01)
    const first=run.frame()
    run.step()
    expect(run.train.ticks).toBe(0)
    run.change({...initialInput,flag:true,stop:place==='konkan'})
    for(let i=0;i<hz*(place==='kasara'?1800:900)&&!run.done;i++) run.step()
    const last=run.frame()
    update(first,last,1,run.input,1,0)
    expect(camera.position.length()).toBeGreaterThan(0)
    expect(last.record?.inputs).toHaveLength(1)
    expect(Math.abs(last.record!.metrics.stopError)).toBeLessThan(2)
    expect(last.speed).toBeLessThan(.04)
  })
}

it('records helper events and the final stop for a heavy ghat run',()=>{
  const run=new Run({route:routes.kasara,engine:'WAP7',coaches:Array(24).fill('ac3')})
  run.change({...initialInput,flag:true})
  for(let i=0;i<2400*hz&&!run.done;i++) run.step()
  const frame=run.frame()
  expect(frame.events).toEqual(expect.arrayContaining(['coupled','detached','summit']))
  expect(frame.record?.metrics.stalled).toBe(true)
})

// Render quality must never change the simulation clock or consist.
it('steps down on sustained slow frames and recovers with headroom',async()=>{
  const {Quality}=await import('./render')
  const {detail}=await import('./stock')
  const q=new Quality()
  let time=0
  function windowOf(ms:number) {
    for(let i=0;i<46;i++) q.sample(time+=ms)
    return q.level
  }
  expect(windowOf(1000/59.94)).toBe(0)
  expect(windowOf(19)).toBe(1)
  expect(windowOf(22)).toBe(2)
  expect(windowOf(30)).toBe(2)
  expect([20,60,150].map(d=>detail(d,q.level))).toEqual([0,1,2])
  expect(windowOf(10)).toBe(1)
  expect(windowOf(10)).toBe(0)
})

it('batches repeated coaches and resets draw counts between cameras',async()=>{
  const T=await import('three')
  const {fleet}=await import('./stock')
  const scene=new T.Scene()
  const run=new Run({route:routes.plains,engine:'WAP7',coaches:['chair','chair','slr']})
  const stock=fleet(scene,run.train,new T.Texture())
  const q=new T.Quaternion()
  for(const i of [1,2]) stock.car(i,new T.Vector3(0,0,i*23.54),q,0)
  const meshes=scene.children.filter(o=>o instanceof T.InstancedMesh)
  expect(meshes.map(m=>m.count)).toContain(4)
  expect(meshes.filter(m=>m.count===2).length).toBeGreaterThanOrEqual(3)
  stock.reset()
  expect(meshes.every(m=>!m.count&&!m.visible)).toBe(true)
  stock.car(3,new T.Vector3(),q,1)
  stock.car(4,new T.Vector3(),q,2)
  expect(meshes.some(m=>m.visible&&m.count>0)).toBe(true)
  expect(scene.children.length).toBeGreaterThan(meshes.length)
})

for(const [place,route] of Object.entries({ ...yardRoutes, delhi: guideways.delhi, bangalore: guideways.bangalore })) {
  it('frames every camera and movie cut on '+place,()=>{
    const engine=route[0].guideway?'L0':route[0].standard?'E5':place==='desert'?'WDP4D':'WAP7'
    const run=new Run({engine,route,middle:engine==='L0'?5:6,coaches:engine==='E5'||engine==='L0'?[]:['chair','slr']})
    const frame=run.frame()
    frame.x=frame.x.map(x=>x+1200)
    const {camera,update,at}=buildScene(run.train)
    camera.aspect=16/9
    camera.updateProjectionMatrix()
    const shots=new Map<number,number[]>()
    for(const mode of [0,1,3,4,5,6,7,2]) {
      const input={...initialInput,camera:mode}
      update(frame,frame,1,input,0,0)
      for(let i=0;i<(mode===2?5:1);i++) {
        update(frame,frame,1,input,2+i*9,0)
        camera.updateMatrixWorld()
        const pose=camera.matrixWorld.toArray()
        if(mode===2) expect(pose).toEqual(shots.get(i+3))
        else shots.set(mode,pose)
        const points=mode===0?[1255]:frame.x.map(x=>x-11.77)
        expect(points.some(x=>{
          const p=at(x).p
          p.y+=2
          p.project(camera)
          return Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1
        }),place+' mode '+mode).toBe(true)
      }
    }
    expect(new Set([...shots.values()].map(p=>p.join())).size).toBe(7)
  })
}

it('matches the Geofabrik 2026-12-13 Kasara to Igatpuri main line',()=>{
  let distance=0
  const portals=[], bridges=[]
  for(const s of routes.kasara) {
    if(s.tunnel) portals.push([Math.round(distance),Math.round(distance+s.length)])
    if(s.bridge) bridges.push([Math.round(distance),Math.round(distance+s.length)])
    if(s.grade) expect(s.grade).toBe(1/37)
    distance+=s.length
  }
  expect(Math.abs(distance/14086-1)).toBeLessThan(.05)
  expect(portals).toEqual([[3598,4069],[6278,6402],[6526,6639],[6832,7450],
    [7593,8052],[8266,8325],[9274,9526]])
  expect(bridges).toEqual([[387,507]])
  const at=alignment(new Run({route:routes.kasara,engine:'VB8',coaches:[]}).train)
  for(const [x,east,north] of [[0,-94.28,176.95],[6737.14,2576.16,5730],[14085.78,9450.79,5273.68]]) {
    expect(at(x).p.x).toBeCloseTo(east)
    expect(at(x).p.z).toBeCloseTo(-north)
  }
})

it('prepares an upcoming chunk once without changing visibility or earlier transforms',()=>{
  const run=new Run({engine:'WAP7',route:routes.plains,coaches:['chair']})
  const world=buildScene(run.train,0,true)
  world.showChunks(0,2,1)
  const first=world.plants[0]
  const matrices=first.fallback.map(mesh=>mesh.instanceMatrix.array.slice())
  world.preloadChunk(600)
  world.preloadChunk(600)
  expect(world.plants).toHaveLength(2)
  expect(world.plants[1].group.visible).toBe(false)
  expect(first.group.visible).toBe(true)
  expect(first.fallback.map(mesh=>mesh.instanceMatrix.array)).toEqual(matrices)
  world.showChunks(200,2)
  expect(world.plants[1].group.visible).toBe(true)
})

it('reuses warmed scene buffers without per-frame vector, matrix or position array copies',async()=>{
  const T=await import('three')
  const run=new Run({engine:'VB8',coaches:[],route:routes.kasara})
  const world=buildScene(run.train)
  const frame=run.frame()
  const input={...initialInput}
  world.prepare()
  world.update(frame,frame,0,initialInput,0,0)
  const children=world.scene.children.length
  const clones=[vi.spyOn(T.Vector3.prototype,'clone'),vi.spyOn(T.Matrix4.prototype,'clone'),
    vi.spyOn(T.Quaternion.prototype,'clone'),vi.spyOn(Float64Array.prototype,'map')]
  try {
    for(let i=0;i<120;i++) {
      input.camera=i%8
      world.update(frame,frame,.5,input,i/60,0,i%3)
    }
    const calls=clones.map(spy=>spy.mock.calls.length)
    expect(calls).toEqual([0,0,0,0])
    expect(world.scene.children.length).toBe(children)
  } finally {
    for(const spy of clones) spy.mockRestore()
  }
})

it('transfers positions and coupler forces without detaching simulation state',()=>{
  const run=new Run({engine:'VB8',coaches:[],route:routes.plains})
  const frame=run.frame()
  const moved=structuredClone(frame,{transfer:[frame.x.buffer,frame.forces.buffer]})
  expect(moved.x[1]).toBeCloseTo(-23.54)
  expect(moved.forces.length).toBe(8)
  expect(run.frame().x).toEqual(moved.x)
})
