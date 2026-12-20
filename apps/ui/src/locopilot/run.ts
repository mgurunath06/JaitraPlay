import { authority, headStart } from './corridor'
import type { Config } from './data'
import { Driver } from './driver'
import { Train, hz } from './physics'
import { weatherAt, type Plan } from './weather'

export const initialInput = { flag: false, auto: true, stop: false, notch: 0, brake: 0,
  coast: false, sand: false, light: true, horn: 0, camera: 0 }
export type Input = typeof initialInput
export class Run {
  train: Train
  driver = new Driver()
  input = initialInput
  inputs: { tick: number, input: Input }[] = []
  events: Train['events'] = []
  peak = 0
  slipping = 0
  done = false
  private mood = { cloud: 0, rain: 0, fog: 0 }
  constructor(readonly config: Config, boost = 1, readonly plan?: Plan) {
    this.train = new Train(config)
    this.train.boost = boost
  }
  change(input: Input) {
    this.input = input
    this.inputs.push({ tick: this.train.ticks, input })
  }
  step() {
    const { train: t, input: u } = this
    if (!u.flag || this.done) return
    const lead = t.cars[0]
    if (this.plan && t.ticks % 12 === 0) t.rain = weatherAt(this.plan, t.ticks / hz, this.mood).rain
    const distance = t.length - lead.x
    const controls = u.auto ? this.driver.update(t) : { ...u }
    if (!u.auto) {
      const { speed, approach } = authority(t)
      if (t.config.engine === 'L0' && lead.v >= speed) controls.notch = 0
      else if (t.config.engine !== 'L0' && lead.v >= Math.min(speed - .55, approach)) {
        controls.notch = 0
        controls.brake = 1
      }
    }
    // Let the pilot start a gentler approach, retaining the driver's final stop.
    if (u.auto && u.stop && distance > 5 && lead.v ** 2 > .52 * distance) {
      controls.brake = Math.max(.42, controls.brake)
      controls.notch = 0
    }
    // Ease off traction above 18 km/h, retaining starts and braking authority.
    if (u.coast && lead.v > 5) controls.notch *= Math.max(0, (10 - lead.v) / 5)
    t.step(distance <= -.5 ? { notch: 0, brake: 1 } : controls)
    this.events.push(...t.events)
    this.peak = Math.max(this.peak, lead.v * 3.6)
    if (t.slip) this.slipping++
    this.done = lead.x >= t.length - .5 && t.cars.every(c => c.v < .01)
  }
  frame() {
    const t = this.train, lead = t.cars[0]
    const metrics = { seconds: t.ticks / hz, energy: t.energy, regen: t.regen,
      peakKmh: this.peak, slipSeconds: this.slipping / hz, stopError: lead.x - t.length, stalled: t.stalled }
    const { aspect, approach, speed } = authority(t)
    const warning = this.input.auto || this.done ? '' :
      lead.v + 2 >= approach ? 'Red ahead. Brake now!' :
      lead.v + 1.5 >= speed ? 'Slow down for the speed limit!' : ''
    const x = new Float64Array(t.cars.length), forces = new Float64Array(t.cars.length)
    for (let i=0;i<x.length;i++) {
      x[i]=t.cars[i].x
      forces[i]=t.cars[i].coupler
    }
    return { headStart: headStart(t), aspect, warning, seconds: metrics.seconds, x, forces,
      speed: lead.v * 3.6, segment: lead.segment, slip: t.slip, notch: t.notch,
      pull: t.cars.reduce((n,c) => n + Math.min(c.te,c.power / Math.max(.01,c.v)) * t.notch / 8, 0),
      weight: t.cars.reduce((n,c) => n + c.mass,0), events: this.events.splice(0),
      record: this.done ? { config: this.config, inputs: this.inputs, metrics } : null }
  }
}
export type Frame = ReturnType<Run['frame']>
