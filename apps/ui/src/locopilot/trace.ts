import { hz, type Train } from './physics'

export function newTrace(paired = false) {
  return { positions: [0], joined: paired ? 0 : Infinity, left: Infinity, stopped: Infinity }
}
export type Trace = ReturnType<typeof newTrace>
export function sample(trace: Trace, t: Train) {
  if (t.ticks % 4 === 0) trace.positions.push(t.cars[0].x)
  if (t.events.includes('coupled')) trace.joined = t.ticks / hz
  if (t.events.includes('detached')) trace.left = t.ticks / hz
  if (t.events.includes('stalled')) trace.stopped = t.ticks / hz
}

export function atTime(trace: Trace, seconds: number) {
  const frame = Math.min(seconds * hz / 4, trace.positions.length - 1)
  const i = Math.floor(frame)
  const x = trace.positions[i]
  return { x: x + ((trace.positions[i+1] ?? x) - x) * (frame-i),
    paired: seconds >= trace.joined && seconds < trace.left,
    stopped: seconds >= trace.stopped && seconds < trace.joined }
}
