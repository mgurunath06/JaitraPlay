import { readSettings } from '../setup/settings'
import type { Config } from './data'
import type { Frame } from './run'

function bus() {
  const ctx=new AudioContext()
  const master=ctx.createGain()
  master.gain.value=readSettings().volumeCap??.7
  master.connect(ctx.destination)
  function note(hz:number,volume:number,duration:number,type:OscillatorType='sine',delay=0) {
    const t=ctx.currentTime+delay, osc=ctx.createOscillator(), gain=ctx.createGain()
    osc.type=type
    osc.frequency.value=hz
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(volume,t+Math.min(duration*.2,.045))
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.connect(gain).connect(master)
    osc.start(t)
    osc.stop(t+duration)
  }
  return {ctx,master,note}
}

export function cue(name:'guard'|'clunk'|'horn') {
  if(!window.AudioContext) return
  const {ctx,note}=bus()
  if(name==='clunk') {
    note(86,.14,.32,'triangle')
    note(278,.064,.14,'square',.04)
  } else if(name==='guard') {
    note(1480,.065,.73)
    note(1510,.04,.69)
  } else for(const hz of [311,466]) note(hz,.082,1.65,'sawtooth')
  setTimeout(()=>void ctx.close(),1800)
}

export function runningSound(engine:Config['engine'],length:number) {
  if(!window.AudioContext) return
  const {ctx,master,note}=bus()
  const diesel=engine==='WDP4D', vb=engine.startsWith('VB')
  const motor=ctx.createOscillator(), power=ctx.createGain()
  motor.type=diesel?'sawtooth':vb?'sine':'triangle'
  power.gain.value=0
  motor.connect(power).connect(master)
  motor.start()
  const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
  const samples=buffer.getChannelData(0)
  for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
  function noise(freq:number) {
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
    source.buffer=buffer
    source.loop=true
    filter.type='bandpass'
    filter.frequency.value=freq
    gain.gain.value=0
    source.connect(filter).connect(gain).connect(master)
    source.start()
    return gain.gain
  }
  const air=noise(4100),crowd=noise(560),wind=noise(1450),rail=noise(310)
  let joint=0,previous=0,nextBell=0
  function update(f:Frame,brake:number) {
    const t=ctx.currentTime,x=f.x[0]
    const rolling=f.record?0:Math.min(1,f.speed/330)
    wind.setTargetAtTime(.17*rolling**2,t,.18)
    rail.setTargetAtTime(.12*rolling,t,.1)
    motor.frequency.setTargetAtTime(diesel?26+f.notch*4:vb?95+f.speed*1.9:145+f.speed*5,t,.12)
    power.gain.setTargetAtTime(f.record?0:.024+.006*f.notch,t,.09)
    if(Math.floor(x/13)>joint) {
      joint=Math.floor(x/13)
      note(103,.09,.12,'triangle')
      note(157,.05,.09,'triangle',Math.min(.24,8.3/f.speed))
    }
    air.setTargetAtTime(brake||previous>f.speed+.02?.075:0,t,.055)
    previous=f.speed
    const station=x<65||length-x<210
    crowd.setTargetAtTime(station?.042:0,t,.28)
    if(station&&t>=nextBell) {
      note(784,.026,1.1)
      note(659,.026,1.2,'sine',.4)
      nextBell=t+9
    }
  }
  return {update,close:()=>void ctx.close()}
}
