import { feel } from './feel'
import type { Train } from './physics'

export type HornTarget={x:number,kind:'crossing'|'tunnel'}

export function segmentAt(train:Train,x:number) {
  let i=0
  while(i<train.ends.length-1&&x>=train.ends[i]) i++
  return train.route[i]
}

export function crossings(train:Train) {
  const result:number[]=[]
  if(train.route[0].standard || train.route[0].guideway) return result
  for(let x=100;x===100||x<train.length-600;x+=1600) {
    const clear=[-20,0,20].every(d=>{
      const s=segmentAt(train,x+d)
      return !s.tunnel&&!s.bridge&&s.grade<=1/100
    })
    if(x===100||clear) result.push(x)
  }
  return result
}

export function hornTargets(train:Train):HornTarget[] {
  const targets:HornTarget[]=crossings(train).map(x=>({x,kind:'crossing'}))
  train.route.forEach((s,i)=>{
    if(s.tunnel&&!train.route[i-1]?.tunnel) targets.push({x:i?train.ends[i-1]:0,kind:'tunnel'})
  })
  return targets.sort((a,b)=>a.x-b.x)
}

// The first crossing is close to the start, so its board moves up to the platform end.
export function whistleBoard(target:HornTarget) {
  return Math.max(65,Math.round((target.x-250)/5)*5)
}

export function hornZone(targets:HornTarget[],x:number) {
  return targets.find(target=>target.x>x&&target.x-x<=feel.hornZone)
}