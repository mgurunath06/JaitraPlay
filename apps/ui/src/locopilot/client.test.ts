import {expect,it,vi} from 'vitest'
import {whatIf} from './client'
import {yardRoutes} from './data'
import {newTrace} from './trace'

it('returns the latest worker comparison within the arrival animation',async()=>{
  vi.useFakeTimers()
  const terminate=vi.fn()
  class SlowWorker {
    terminate=terminate
    onmessage!:(e:unknown)=>void
    postMessage() {
      setTimeout(()=>this.onmessage({data:{value:{results:[],lesson:'First'},done:false}}),500)
      setTimeout(()=>this.onmessage({data:{value:{results:[],lesson:'Second'},done:false}}),1300)
    }
  }
  vi.stubGlobal('Worker',SlowWorker)
  try {
    const actual={seconds:400,topKmh:180,neededBanker:false,completed:true,slipSeconds:0,kWh:1,trace:newTrace()}
    const replay=whatIf({engine:'VB8',coaches:[],route:yardRoutes.speed},actual)
    await vi.advanceTimersByTimeAsync(1500)
    expect((await replay).lesson).toBe('Second')
    expect(terminate).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
