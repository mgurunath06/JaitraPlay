// @vitest-environment node
import { expect, it } from 'vitest'
import { routes } from './data'
import { initialInput, Run } from './run'
import { hz } from './physics'
import { alignment, buildScene } from './scene'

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
    for(let i=0;i<hz*900&&!run.done;i++) run.step()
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
  for(let i=0;i<1200*hz&&!run.done;i++) run.step()
  const frame=run.frame()
  expect(frame.events).toEqual(expect.arrayContaining(['coupled','detached','summit']))
  expect(frame.record?.metrics.stalled).toBe(true)
})
