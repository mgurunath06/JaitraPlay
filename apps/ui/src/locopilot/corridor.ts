import { feel } from './feel'
import { hz, type Train } from './physics'

export const block = 500
const aspects = ['red', 'yellow', 'double yellow', 'green'] as const

// The local waits in block two, accelerates for 20 seconds, then runs through.
export function occupied(seconds: number) {
  const t = Math.max(0, seconds - 95)
  return 1120 + (t < 20 ? .5 * t * t : 20 * t - 200)
}

export function aspect(post: number, rear: number) {
  const ahead = Math.floor((rear - post) / block)
  return aspects[ahead < 0 || ahead > 2 ? 3 : ahead]
}

export function trafficRear(kind:string,start:number,seconds:number) {
  if(kind==='local') return occupied(seconds)
  const speed=kind==='goods'?-15:kind==='bullet'?-75:start<0?34:-22
  return start+speed*seconds
}

export function traffic(place: string, seconds: number) {
  const trains = []
  if (place === 'Plains') {
    trains.push({ kind: 'local', lane: 0, rear: occupied(seconds), direction: 1 })
    trains.push({ kind: 'express', lane: -16, rear: -560, direction: 1 })
    trains.push({ kind: 'goods', lane: -22, rear: 3400, direction: -1 })
  }
  const fast = place === 'Ahmedabad' || place === 'Mumbai'
  trains.push({ kind: fast ? 'bullet' : 'express', lane: -6,
    rear: fast ? 12000 : 2100, direction: -1 })
  for(const t of trains) t.rear=trafficRear(t.kind,t.rear,seconds)
  return trains
}

export function headStart(train: Train) {
  return train.boost > 1 ? feel.boostTrafficSeconds : 0
}

export function authority(train: Train) {
  const { x, segment } = train.cars[0]
  const rear = train.route.at(-1)?.station === 'Plains' ? occupied(train.ticks / hz + headStart(train)) : Infinity
  const post = (Math.floor(x / block) + 1) * block
  const red = Math.floor(rear / block) * block
  const distance = red < train.length ? red - x : Infinity
  let speed = Math.min(train.engine.limit, train.route[segment].limit) / 3.6
  for (let i = segment; i + 1 < train.route.length; i++) {
    const next = train.route[i + 1].limit / 3.6
    speed = Math.min(speed, Math.sqrt(next ** 2 + .64 * Math.max(0, train.ends[i] - x - 20)))
  }
  const approach = distance <= 22 ? 0 : Math.sqrt(.64 * Math.max(0, distance - 12))
  return { aspect: aspect(post, rear), distance, speed, approach }
}
