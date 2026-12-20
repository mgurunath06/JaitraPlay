import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runningSound } from './sound'

// Records what the horn schedules. Nothing is rendered.
class Param {
  value=0
  calls:[name:string,value:number,at:number][]=[]
  setValueAtTime(value:number,at:number) { this.calls.push(['set',value,at]) }
  linearRampToValueAtTime(value:number,at:number) { this.calls.push(['ramp',value,at]) }
  exponentialRampToValueAtTime(value:number,at:number) { this.calls.push(['ramp',value,at]) }
  setTargetAtTime(value:number,at:number) { this.calls.push(['target',value,at]) }
  cancelScheduledValues() {}
}
class Source {
  buffer:unknown
  loop=false
  playbackRate=new Param()
  frequency=new Param()
  type=''
  started?:number
  stopped?:number
  connect<T>(to:T) { return to }
  start(at=0) { this.started=at }
  stop(at=0) { this.stopped=at }
}
let gains:Param[],sources:Source[],context:{currentTime:number}
const recording={recorded:true}

beforeEach(()=>{
  gains=[]
  sources=[]
  function source() {
    const node=new Source()
    sources.push(node)
    return node
  }
  const adopt=(made:typeof context)=>{ context=made }
  class Context {
    currentTime=0
    state='running'
    sampleRate=8000
    baseLatency=.01
    outputLatency=.04
    destination={}
    constructor() { adopt(this) }
    createGain() {
      const gain=new Param()
      gains.push(gain)
      return {gain,connect:<T>(to:T)=>to}
    }
    createBufferSource=source
    createOscillator=source
    createWaveShaper() { return {curve:null,connect:<T>(to:T)=>to} }
    createDelay() { return {delayTime:new Param(),connect:<T>(to:T)=>to} }
    createBiquadFilter() { return {type:'',frequency:new Param(),connect:<T>(to:T)=>to} }
    createBuffer() { return {copyToChannel() {}} }
    decodeAudioData() { return Promise.resolve(recording) }
    close() { return Promise.resolve() }
  }
  vi.stubGlobal('AudioContext',Context)
  vi.stubGlobal('fetch',vi.fn(()=>Promise.resolve({ok:true,arrayBuffer:()=>Promise.resolve(new ArrayBuffer(0))})))
})
afterEach(()=>vi.unstubAllGlobals())

it('sounds the recorded horn while held, gives a tap a short blast and ducks everything else',async ()=>{
  const speaker=runningSound('WAP7',7000)!
  await vi.waitFor(()=>expect(performance.getEntriesByName('locopilot:horn-ready')).not.toHaveLength(0))
  const others=gains[1]

  context.currentTime=10
  const held=sources.at(-1)!
  expect(held.buffer).toBe(recording)
  expect(held.started).toBeUndefined()
  speaker.hornOn()
  expect(sources.at(-1)).toBe(held)
  expect(held.started).toBe(0)
  expect(held.loop).toBe(true)
  expect(others.calls.at(-1)).toEqual(['target',.45,10])
  context.currentTime=14
  expect(held.stopped).toBeUndefined()
  const count=sources.length
  speaker.hornOn()
  expect(sources).toHaveLength(count)
  speaker.hornOff()
  expect(held.stopped).toBeCloseTo(14.4)
  expect(others.calls.at(-1)![1]).toBe(1)

  context.currentTime=20
  const tap=sources.at(-1)!
  expect(tap).not.toBe(held)
  speaker.hornOn()
  context.currentTime=20.05
  speaker.hornOff()
  expect(tap.stopped).toBeCloseTo(20.85)
  speaker.close()
})
