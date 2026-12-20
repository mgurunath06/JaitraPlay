import { readSettings } from '../setup/settings'
import type { Config } from './data'
import type { Frame } from './run'

type Loop={hz:number,tones:[ratio:number,level:number][],beat?:[hz:number,depth:number],hiss?:number}
type Voice={idle:Loop,drive:Loop,
  idleRate:(notch:number)=>number,driveRate:(kmh:number,notch:number)=>number,levels:[idle:number,coast:number,load:number]}

const hum:Loop={hz:100,tones:[[1,.5],[2,.8],[3,.25],[4,.3],[6,.12]],hiss:.16}
const whine:Loop={hz:260,tones:[[1,.35],[2,1],[3,.22],[4,.5],[6,.18]],beat:[3,.12]}
const inverter:Loop={hz:220,tones:[[1,1],[2,.28],[3,.4],[5,.1]],beat:[1,.08]}
// The inverters of a trainset step through pulse patterns while pulling away.
const shifting=(kmh:number)=>kmh<36?.62+kmh%12/12*.75+Math.floor(kmh/12)*.12:.95+kmh/150
const trainset:Voice={idle:{hz:60,tones:[[1,.3],[3,.25]],hiss:.3},drive:inverter,
  idleRate:()=>1,driveRate:shifting,levels:[.07,.035,.15]}
// A new engine needs one entry here. Loops are generated once and only their pitch and gain move.
export const voices:Record<Config['engine'],Voice>={
  WAP7:{idle:hum,drive:whine,idleRate:n=>1+n*.012,driveRate:(v,n)=>.5+v/62+n*.012,levels:[.09,.035,.2]},
  WAP7HS:{idle:hum,drive:{...whine,hz:300},idleRate:n=>1+n*.012,driveRate:(v,n)=>.5+v/74+n*.012,levels:[.09,.035,.2]},
  Steam:{idle:{hz:48,tones:[[1,.2]],hiss:.55},drive:{hz:68,tones:[[1,.65],[2,.3]],hiss:.8},
    idleRate:()=>1,driveRate:v=>.9+v/250,levels:[.07,.08,.44]},
  Freight:{idle:{...hum,hz:75,hiss:.3},drive:{...whine,hz:125,beat:[5,.3]},
    idleRate:n=>.9+n*.012,driveRate:v=>.6+v/65,levels:[.12,.07,.24]},
  WAG12B:{idle:{...hum,hz:82},drive:{...whine,hz:144,beat:[4,.2]},
    idleRate:n=>.95+n*.01,driveRate:v=>.6+v/60,levels:[.12,.06,.25]},
  WDG4:{idle:{...hum,hz:34,beat:[6,.5]},drive:{...hum,hz:48,beat:[9,.55],hiss:.25},
    idleRate:n=>.8+n*.14,driveRate:(_,n)=>.8+n*.16,levels:[.14,.08,.3]},
  WAG9:{idle:{...hum,hiss:.24},drive:{...whine,hz:180,tones:[[1,.9],[2,.8],[3,.4],[4,.2]]},
    idleRate:n=>.96+n*.01,driveRate:(v,n)=>.5+v/55+n*.015,levels:[.11,.04,.22]},
  // A sixteen-cylinder two-stroke: deep firing pulses with an uneven crank beat.
  WDP4D:{idle:{hz:36,tones:[[1,1],[2,.8],[3,.6],[4,.5],[5,.28],[6,.3],[8,.2],[11,.1]],beat:[6,.62],hiss:.12},
    drive:{hz:45,tones:[[1,.8],[2,1],[3,.75],[4,.6],[6,.45],[8,.3],[12,.16]],beat:[9,.5],hiss:.2},
    idleRate:n=>.9+n*.13,driveRate:(v,n)=>.75+n*.17+v/900,levels:[.2,.04,.3]},
  L0:{idle:{hz:90,tones:[[1,1],[2,.12]]},drive:{hz:155,tones:[[1,1],[2,.18],[3,.06]]},
    idleRate:()=>1,driveRate:v=>.7+v/300,levels:[.025,.075,.06]},
  VB:trainset,VB8:trainset,VB16:trainset,VB20:trainset,
  VBS:{...trainset,drive:{...inverter,hz:200},levels:[.06,.03,.14]},
  E5:{idle:{hz:70,tones:[[1,.2],[4,.15]],hiss:.32},drive:{...inverter,hz:330,tones:[[1,1],[2,.5],[4,.18]]},
    idleRate:()=>1,driveRate:v=>.6+v/260,levels:[.06,.03,.13]},
}

// Two seconds with a whole number of cycles, so the loop has no seam.
export function renderLoop({hz,tones,beat=[0,0],hiss=0}:Loop,rate:number,random=Math.random) {
  const data=new Float32Array(rate*2)
  let smooth=0,peak=0
  for(let i=0;i<data.length;i++) {
    const t=i/rate
    let value=0
    for(const [ratio,level] of tones) value+=level*Math.sin(2*Math.PI*hz*ratio*t+ratio)
    smooth+=(random()*2-1-smooth)*.28
    value=value*(1-beat[1]*(.5+.5*Math.sin(2*Math.PI*beat[0]*t)))+smooth*hiss*6
    data[i]=value
    peak=Math.max(peak,Math.abs(value))
  }
  for(let i=0;i<data.length;i++) data[i]/=peak
  return data
}

function bus(latencyHint:AudioContextLatencyCategory|number='interactive') {
  const ctx=new AudioContext({latencyHint})
  const master=ctx.createGain(),clip=ctx.createWaveShaper(),rest=ctx.createGain()
  master.gain.value=readSettings().volumeCap??.7
  // The shaper clamps the mix at full scale, so nothing can exceed the volume cap.
  clip.curve=new Float32Array([-1,1])
  clip.connect(master).connect(ctx.destination)
  rest.connect(clip)
  function note(hz:number,volume:number,duration:number,type:OscillatorType='sine',delay=0) {
    const t=ctx.currentTime+delay, osc=ctx.createOscillator(), gain=ctx.createGain()
    osc.type=type
    osc.frequency.value=hz
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(volume,t+Math.min(duration*.2,.045))
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.connect(gain).connect(rest)
    osc.start(t)
    osc.stop(t+duration)
  }
  function buffer(data:Float32Array<ArrayBuffer>) {
    const result=ctx.createBuffer(1,data.length,ctx.sampleRate)
    result.copyToChannel(data,0)
    return result
  }
  return {ctx,clip,rest,note,buffer}
}

export function cue(name:'guard'|'clunk') {
  if(!window.AudioContext) return
  const {ctx,note}=bus()
  if(name==='clunk') {
    note(86,.14,.32,'triangle')
    note(278,.064,.14,'square',.04)
  } else {
    note(1480,.065,.73)
    note(1510,.04,.69)
  }
  setTimeout(()=>void ctx.close(),1800)
}

const ducked=.45
export function runningSound(engine:Config['engine'],length:number) {
  if(!window.AudioContext) return
  const {ctx,clip,rest,note,buffer}=bus(.003)
  function keepRunning() {
    if(ctx.state==='suspended') void ctx.resume()
  }
  ctx.onstatechange=keepRunning
  keepRunning()
  const maglev=engine==='L0'
  const voice=voices[engine]
  function loop(data:AudioBuffer,out:AudioNode=rest) {
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    source.buffer=data
    source.loop=true
    gain.gain.value=0
    source.connect(gain).connect(out)
    source.start()
    return {gain:gain.gain,rate:source.playbackRate}
  }
  const idle=loop(buffer(renderLoop(voice.idle,ctx.sampleRate)))
  const drive=loop(buffer(renderLoop(voice.drive,ctx.sampleRate)))
  const samples=new Float32Array(ctx.sampleRate*2)
  for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
  const hiss=buffer(samples)
  function noise(freq:number) {
    const filter=ctx.createBiquadFilter()
    filter.type='bandpass'
    filter.frequency.value=freq
    filter.connect(rest)
    return {...loop(hiss,filter),pitch:filter.frequency}
  }
  const air=noise(4100),crowd=noise(560),wind=noise(900),rail=noise(310),rain=noise(2600)

  // One wheelset over a rail joint: a steel tick and the thud of the bogie.
  const tick=new Float32Array(Math.round(ctx.sampleRate*.14))
  for(let i=0;i<tick.length;i++) {
    const t=i/ctx.sampleRate
    tick[i]=.7*Math.exp(-t*42)*Math.sin(2*Math.PI*104*t)+.35*Math.exp(-t*150)*samples[i]+
      .25*Math.exp(-t*70)*Math.sin(2*Math.PI*410*t)
  }
  const clack=buffer(tick)
  function hit(volume:number,delay=0,pitch=1) {
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    source.buffer=clack
    source.playbackRate.value=pitch
    gain.gain.value=volume
    source.connect(gain).connect(rest)
    source.start(ctx.currentTime+delay)
  }

  // Two-tone stand-in until the recorded horn has decoded, so a press is never silent.
  let horn=buffer(renderLoop({hz:105,tones:[[3,.6],[4,1],[6,.7],[8,.45],[12,.3]],hiss:.05},ctx.sampleRate))
  if(engine==='Steam') horn=buffer(renderLoop({hz:375,tones:[[1,1],[1.2,.8],[1.6,.6],[2,.35]],beat:[5,.12],hiss:.09},ctx.sampleRate))
  else if(maglev) horn=buffer(renderLoop({hz:110,tones:[[4,1],[6,.5],[8,.24]],beat:[2,.55]},ctx.sampleRate))
  else void fetch('./locopilot/horn.wav').then(response=>{
    if(!response.ok) throw Error('horn.wav')
    return response.arrayBuffer()
  }).then(data=>ctx.decodeAudioData(data)).then(sample=>{
    horn=sample
    nextHorn=prepareHorn()
    performance.mark('locopilot:horn-ready')
  }).catch(error=>{
    if(ctx.state!=='closed') console.warn('Loco Pilot horn recording unavailable',error)
  })
  const echo=ctx.createGain(),delay=ctx.createDelay(1),again=ctx.createGain()
  echo.gain.value=0
  delay.delayTime.value=.38
  again.gain.value=.42
  echo.connect(delay).connect(clip)
  delay.connect(again).connect(delay)
  // Buffer sources are single-use. Wire the next one while the horn is up.
  function prepareHorn() {
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    source.buffer=horn
    source.loop=true
    gain.gain.value=0
    source.connect(gain).connect(clip)
    gain.connect(echo)
    return {source,gain}
  }
  let nextHorn=prepareHorn()
  let blast:{source:AudioBufferSourceNode,gain:GainNode,since:number}|undefined
  function hornOn(pressed=performance.now()) {
    if(blast) return
    const {source,gain}=nextHorn,t=ctx.currentTime
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(maglev?.24:.85,t+(maglev?.035:.004))
    source.start()
    rest.gain.cancelScheduledValues(t)
    rest.gain.setTargetAtTime(ducked,t,.02)
    blast={source,gain,since:t}
    const now=performance.now()
    performance.measure('locopilot:horn',{detail:{handler:now-pressed,base:ctx.baseLatency*1000,output:(ctx.outputLatency||0)*1000},start:Math.min(pressed,now),
      end:now+1000*(ctx.baseLatency+(ctx.outputLatency||0))})
  }
  function hornOff() {
    if(!blast) return
    const {source,gain,since}=blast
    blast=undefined
    // A tap still gives one short, complete blast.
    const end=Math.max(ctx.currentTime,since+.45)
    gain.gain.setTargetAtTime(0,end,.05)
    source.stop(end+.4)
    rest.gain.setTargetAtTime(1,end+.05,.22)
    nextHorn=prepareHorn()
  }

  let joint=0,previous=0,nextBell=0
  function update(f:Frame,brake:number,world:{rain:number,echo:boolean}) {
    const t=ctx.currentTime,x=f.x[0],moving=f.record?0:1
    const pace=Math.min(1.25,f.speed/(maglev?400:160))*moving,load=f.notch/8*moving
    idle.rate.setTargetAtTime(voice.idleRate(f.notch),t,.25)
    idle.gain.setTargetAtTime(moving*voice.levels[0]*(1+.35*load),t,.12)
    drive.rate.setTargetAtTime(voice.driveRate(f.speed,f.notch),t,.1)
    // Four exhaust strokes per revolution of a 1.85 m driving wheel.
    const chuff=engine==='Steam'?Math.exp(-6*((Math.abs(x)*4/(Math.PI*1.85))%1))*Math.min(1,f.speed):1
    drive.gain.setTargetAtTime(chuff*(voice.levels[1]*Math.min(1,pace*4)+
      voice.levels[2]*load*(.65+.35*Math.min(1,pace*2))),t,engine==='Steam'?.009:.1)
    wind.gain.setTargetAtTime(.34*pace**1.8,t,.18)
    wind.pitch.setTargetAtTime(650+1100*pace,t,.2)
    rail.gain.setTargetAtTime(maglev?0:.2*pace,t,.1)
    rain.gain.setTargetAtTime(.1*world.rain,t,.4)
    echo.gain.setTargetAtTime(world.echo?.5:0,t,.08)
    if(!maglev&&Math.floor(x/13)>joint) {
      joint=Math.floor(x/13)
      const volume=.12+.12*Math.min(1,pace*1.6)
      hit(volume)
      hit(volume*.75,Math.min(.3,10/Math.max(f.speed,1)),1.12)
    }
    air.gain.setTargetAtTime(brake||previous>f.speed+.02?.075:0,t,.055)
    previous=f.speed
    const station=x<65||length-x<210
    crowd.gain.setTargetAtTime(station?.042:0,t,.28)
    if(station&&t>=nextBell) {
      note(784,.026,1.1)
      note(659,.026,1.2,'sine',.4)
      nextBell=t+9
    }
  }
  // Slack running out of each coupler in turn, quieter towards the tail.
  function ripple(cars:number) {
    if(maglev) return
    for(let i=0;i<Math.min(12,cars-1);i++) hit(.34*.86**i,.05+i*.085,.6+i%3*.06)
  }
  return {update,ripple,hornOn,hornOff,close:()=>{
    ctx.onstatechange=null
    void ctx.close()
  }}
}
