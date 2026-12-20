import type { Train } from './physics'

// Keep the existing 0 (cab), 1 (engine) and positive movie shots.
// Negative camera values follow a zero-based physics vehicle index.
export function cameraCycle(train:Train) {
  const {second,coaches}=train.config
  const first=train.engine.cars?0:second?2:1
  const last=train.engine.cars?train.engine.cars-1:first+coaches.length-1
  const views=[{camera:0,line:'Cockpit!'},{camera:1,line:'Behind the engine!'}]
  for(let i=Math.min(first+2,last);i>0;i=Math.min(i+2,last)) {
    const number=i-first+1
    const line=number===0?'Second engine!':coaches[number-1]==='slr'?'Brake van!':`Coach ${number}!`
    views.push({camera:-i,line})
    if(i===last) break
  }
  return views
}

// The right tunnel wall starts at 2.95 m, platform roofs at 2.5 m.
// Reserve room for cant and the near plane, easing in before each portal.
export function clipGuard(train:Train) {
  const tight=[[-5,205],[train.length-310,train.length+210]]
  train.route.forEach((s,i)=>{
    if(s.tunnel||s.bridge) tight.push([train.ends[i]-s.length-105,train.ends[i]+105])
  })
  return (eye:number)=>{
    let distance=55
    for(let i=0;i<tight.length;i++) {
      const span=tight[i]
      distance=Math.min(distance,Math.max(0,span[0]-eye,eye-span[1]))
    }
    const t=distance/55
    return 2.15+2.45*t*t*(3-2*t)
  }
}
