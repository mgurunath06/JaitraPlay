import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Drive from './Drive'
import { guideways, yardRoutes, type Config } from './data'
import { Run, type Input } from './run'
import { Train } from './physics'
import type { buildScene } from './scene'

const warm=vi.hoisted(()=>vi.fn<()=>Promise<void>>())

vi.mock('three',async importOriginal=>({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {},
}))
vi.mock('./render',async importOriginal=>({
  ...await importOriginal<typeof import('./render')>(),
  pipeline: (_renderer:unknown,world:ReturnType<typeof buildScene>)=>({
    draw:()=>world.plants.length>=2&&world.scene.children.some(object=>object.type==='Mesh'||object.type==='InstancedMesh'),
    warm:async (pose:(mode:number)=>void)=>{
      pose(1)
      await warm()
    },
    useEnvironment:vi.fn(),
    dispose:()=>world.showValley.dispose(),
  }),
}))
vi.mock('./sound',()=>({runningSound:()=>null,cue:vi.fn()}))
vi.mock('../components/mimo',()=>({speakMimo:vi.fn()}))

afterEach(()=>{
  cleanup()
  vi.restoreAllMocks()
  warm.mockReset()
  vi.unstubAllGlobals()
})

it.each(Object.entries({ ...yardRoutes, delhi: guideways.delhi, bangalore: guideways.bangalore }))('renders %s and accepts driving input within the headless budget',async (place,route)=>{
  const inputs:Input[]=[]
  class PhysicsWorker {
    onmessage?: (event:MessageEvent)=>void
    run?: Run
    postMessage({config,input}:{config?:Config,input:Input}) {
      if(config) this.run=new Run(config)
      inputs.push(input)
      this.run?.change(input)
      queueMicrotask(()=>this.onmessage?.({data:this.run?.frame()} as MessageEvent))
    }
    terminate() { this.onmessage=undefined }
  }
  vi.stubGlobal('Worker',PhysicsWorker)
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}})
  vi.stubGlobal('fetch',vi.fn(()=>new Promise(()=>{})))
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillRect(){},fillText(){}} as unknown as ReturnType<HTMLCanvasElement['getContext']>)
  const engine=route[0].guideway?'L0':route[0].standard?'E5':place==='desert'?'WDP4D':'WAP7'
  const train=new Train({engine,route,coaches:engine==='E5'||engine==='L0'?[]:['chair','slr']})
  const budget=process.env.CI?3000:1500
  let finishWarm!:()=>void
  warm.mockReturnValue(new Promise<void>(resolve=>{finishWarm=resolve}))
  const start=performance.now()
  render(<Drive train={train} exit={vi.fn()} choose={vi.fn()}/>)
  expect(screen.getByRole('progressbar')).toBeVisible()
  await waitFor(()=>expect(warm).toHaveBeenCalled(),{timeout:budget})
  expect(screen.getByRole('progressbar')).toBeVisible()
  finishWarm()
  await waitFor(()=>expect(screen.queryByRole('progressbar')).toBeNull(),{timeout:budget})
  fireEvent.click(screen.getByRole('button',{name:/Guard/}))
  expect(inputs.at(-1)?.flag).toBe(true)
  expect(performance.now()-start).toBeLessThanOrEqual(budget)
  const button=screen.getByRole('button',{name:'Horn'})
  const honks=inputs.at(-1)!.horn
  fireEvent.keyDown(window,{key:'h'})
  fireEvent.keyDown(window,{key:'h',repeat:true})
  expect(button).toHaveAttribute('data-sounding','true')
  expect(inputs.at(-1)!.horn).toBe(honks+1)
  fireEvent.keyUp(window,{key:'h'})
  await waitFor(()=>expect(button).toHaveAttribute('data-sounding','false'))
  fireEvent.click(button)
  expect(inputs.at(-1)!.horn).toBe(honks+2)
})

it.each([['day',false],['night',true]] as const)('starts a %s run with the headlight set for the light outside',(time,on)=>{
  vi.stubGlobal('Worker',class {postMessage(){} terminate(){}})
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null)
  const train=new Train({engine:'WAP7',route:yardRoutes.plains,coaches:['chair','slr']})
  render(<Drive train={train} exit={vi.fn()} choose={vi.fn()} sky={{time,weather:'clear'}}/>)
  expect(screen.getByRole('button',{name:/🔦/})).toHaveAttribute('aria-pressed',String(on))
})
