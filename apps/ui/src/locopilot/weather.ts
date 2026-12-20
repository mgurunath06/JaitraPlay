import { feel } from './feel'

export type Weather='clear'|'cloudy'|'rain'|'fog'|'snow'|'sandstorm'
export type SkyChoice={time:'day'|'night'|'changing',weather:Weather|'surprise'}
export type Plan={hour:number,moving:boolean,steps:{at:number,over:number,weather:Weather}[]}
export const defaultSky:SkyChoice={time:'changing',weather:'surprise'}
export const noon:Plan={hour:11,moving:false,steps:[{at:0,over:0,weather:'clear'}]}

const looks={sandstorm:[.55,0,1],clear:[0,0,0],cloudy:[1,0,0],rain:[1,1,0],snow:[1,1,.08],fog:[.65,0,1]}

export function makePlan(choice:SkyChoice,place:{coast?:boolean,ghat?:boolean}={},random=Math.random):Plan {
  const hour=choice.time==='day'?11:choice.time==='night'?22.5:random()*24
  const moving=choice.time==='changing'
  if(choice.weather!=='surprise') return {hour,moving,steps:[{at:0,over:0,weather:choice.weather}]}
  const likely:Weather[]=['clear','cloudy','rain',...(place.ghat?['fog','fog'] as const:['clear','fog'] as const)]
  let weather:Weather=place.coast?'rain':likely[Math.floor(random()*likely.length)]
  const steps:Plan['steps']=[{at:0,over:0,weather}]
  for(let at=25+random()*30;at<1800;) {
    const others=likely.filter(next=>next!==weather)
    weather=others[Math.floor(random()*others.length)]
    const over=60+random()*30
    steps.push({at,over,weather})
    at+=over+30+random()*45
  }
  return {hour,moving,steps}
}

export function hourAt(plan:Plan,seconds:number) {
  return plan.moving?(plan.hour+seconds*24/(feel.dayMinutes*60))%24:plan.hour
}

export const isNight=(hour:number)=>hour<5.6||hour>=18.6

function current(plan:Plan,seconds:number) {
  let i=plan.steps.length-1
  while(i&&plan.steps[i].at>seconds) i--
  return i
}

export function weatherAt(plan:Plan,seconds:number,out={cloud:0,rain:0,fog:0}) {
  const i=current(plan,seconds),step=plan.steps[i]
  const to=looks[step.weather],from=looks[(plan.steps[i-1]??step).weather]
  const linear=step.over?Math.min(1,(seconds-step.at)/step.over):1
  const t=linear*linear*(3-2*linear)
  out.cloud=from[0]+(to[0]-from[0])*t
  out.rain=from[1]+(to[1]-from[1])*t
  out.fog=from[2]+(to[2]-from[2])*t
  return out
}

// Wiper playback rate: parked when nearly dry, then quicker with the rain. Quarter steps keep the HUD still.
export const wiperRate=(rain:number)=>rain>.25?.5+Math.round(rain*4)/4:0

// Weather as Mimo would name it, once the change is easy to see.
export function weatherName(plan:Plan,seconds:number) {
  const i=current(plan,seconds),step=plan.steps[i]
  return plan.steps[i&&seconds<step.at+step.over*.4?i-1:i].weather
}