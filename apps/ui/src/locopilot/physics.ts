import { feel } from './feel'
import { banker, configError, engines, ratings, tare, type Config, type Segment } from './data'

export const hz = 120
const dt = 1 / hz
export type Controls = { notch: number, brake: number, sand?: boolean }
type Event = 'station' | 'tunnel' | 'summit' | 'coupled' | 'detached' | 'stalled'

function vehicle(x: number, mass: number, te = 0, power = 0) {
  return { x, v: 0, mass, te, power, segment: 0, brake: 0, slip: false, coupler: 0 }
}

// Mutable step output. Positions refer to the front of each vehicle.
export class Train {
  readonly cars: ReturnType<typeof vehicle>[] = []
  readonly ends: number[] = []
  readonly events: Event[] = []
  readonly engine
  readonly route: Segment[]
  readonly length: number
  private readonly noseDrag: number
  private readonly carDrag: number
  private readonly drag: number[] = []
  private readonly pipe: Float64Array
  private slow = 0
  private next = 0
  // Play settings. What-if leaves them at the real engine on the route's own rails.
  boost = 1
  rain = 0
  ticks = 0
  notch = 0
  brake = 0
  guardian = false
  slip = false
  banker: 'none' | 'paired' | 'detached' = 'none'
  stalled = false
  energy = 0
  regen = 0

  constructor(readonly config: Config) {
    const error = configError(config)
    if (error) throw new Error(error)
    // Streamlined E5 nose, including short two-cab formations.
    this.noseDrag = config.engine === 'E5' ? 0.000024 : 0.00009
    this.carDrag = config.engine === 'E5' ? 0.000016 : 0.000025
    this.route = config.route
    let end = 0
    for (const s of this.route) {
      this.ends.push(end += s.length)
      this.drag.push(9.81 * s.grade / Math.hypot(1, s.grade) + (s.radius ? 4 / s.radius : 0))
    }
    this.length = end
    const e = this.engine = ratings(config)
    if (e.cars) {
      for (let i = 0; i < e.cars; i++) {
        const share = config.engine === 'L0' ? 1 / e.cars : i % 2 ? 0 : 1 / Math.ceil(e.cars / 2)
        this.cars.push(vehicle(-i * 23.54, e.mass / e.cars, e.te * share, e.power * share))
      }
    } else {
      for (const id of [config.engine, config.second]) {
        if (!id) continue
        const loco = engines[id]
        const sections = id === 'WAG12B' ? 2 : 1
        for (let i = 0; i < sections; i++)
          this.cars.push(vehicle(-23.54 * this.cars.length, loco.mass/sections, loco.te/sections, loco.power/sections))
      }
      for (const kind of config.coaches)
        this.cars.push(vehicle(-23.54 * this.cars.length, tare[kind] + 4))
    }
    this.pipe = new Float64Array((this.cars.length + 2) * 7)
    if (config.banker === 'paired') this.couple()
  }

  private couple() {
    for (let i = 0; i < 2; i++) {
      const tail = this.cars[this.cars.length - 1]
      const car = vehicle(tail.x - 23.54, banker.mass, banker.te, banker.power)
      car.v = tail.v
      this.cars.push(car)
    }
    this.banker = 'paired'
    this.events.push('coupled')
  }

  step(input: Controls) {
    const cars = this.cars
    const lead = cars[0]
    this.events.length = 0
    const limit = Math.min(this.engine.limit, this.route[lead.segment].limit)
    this.guardian = lead.v * 3.6 > limit + (this.guardian ? 0 : 8)
    this.brake = this.guardian ? 1 : input.brake
    this.notch = this.brake || lead.v * 3.6 >= this.engine.limit ? 0 : input.notch
    this.slip = false
    let delay = this.ticks++ % this.pipe.length
    this.pipe[delay] = this.brake
    let pull = 0
    const floating = this.config.engine === 'L0'
    const maxBrake = floating ? .65 : this.engine.cars ? 1.1 : this.config.engine === 'Freight' || this.route[0].goods ? .55 : 0.8
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      const v = c.v
      let force = pull
      pull = 0
      if (i + 1 < cars.length) {
        const rear = cars[i + 1]
        const gap = c.x - rear.x - 23.54
        if (gap > 0.03 || gap < -0.03)
          pull = 6000 * (gap > 0 ? gap - 0.03 : gap + 0.03) + 330 * (v - rear.v)
      }
      c.coupler = pull
      force -= pull
      c.slip = false
      if (c.te && this.notch) {
        const s = this.route[c.segment]
        const boost = s.grade > feel.boostMaxGrade ? 1 : this.boost
        const grip = (s.wet ? 0.18 : s.tunnel ? 0.30 : 0.30 - 0.12 * this.rain) + (input.sand ? 0.05 : 0)
        const cap = boost * grip * c.mass * 9.81
        // EMU passenger comfort ramp limits acceleration even with spare motor torque.
        const demand = boost * this.notch / 8 * Math.min(c.te, c.power / Math.max(v, 0.01))
        let drive = this.engine.cars && i < this.engine.cars ? Math.min(demand, 1.14 * boost * c.mass) : demand
        if (!floating && drive > cap) {
          c.slip = this.slip = true
          drive = 0.8 * cap
        }
        force += drive
        this.energy += drive * v * dt / 3600
      }
      c.brake += ((floating ? this.brake : this.pipe[delay]) - c.brake) * (dt / 0.45)
      if ((delay -= 7) < 0) delay += this.pipe.length
      const braking = maxBrake * c.brake
      if (c.te && braking && (i > 0 || this.config.engine !== 'WDG4' && this.config.engine !== 'WDP4D' && this.config.engine !== 'Steam'))
        this.regen += 0.7 * Math.min(c.power, braking * c.mass * v) * dt / 3600
      // Forward-only controls: static reactions hold at zero instead of reversing.
      // Guidance losses saturate while aerodynamic resistance grows quadratically.
      const davis = floating ? .045 * v / (v + 12) + .000021 * v * v : 0.014 + v * (0.00018 + v * (i ? this.carDrag : this.noseDrag))
      c.v = Math.max(0, v + dt * (force / c.mass - this.drag[c.segment] - davis - braking))
      c.x += c.v * dt
      if (c.x >= this.ends[c.segment] && c.segment + 1 < this.route.length) c.segment++
    }

    // Allow half a metre for the stopping point at a platform.
    while (this.next < this.route.length) {
      const s = this.route[this.next]
      if (lead.x < this.ends[this.next] - (s.station ? 0.5 : 0)) break
      if (s.station) this.events.push('station')
      if (s.summit) {
        this.events.push('summit')
        if (this.banker === 'paired') {
          cars.length -= 2
          cars[cars.length - 1].coupler = 0
          this.banker = 'detached'
          this.events.push('detached')
        }
      }
      if (this.route[++this.next]?.tunnel) this.events.push('tunnel')
    }
    this.slow = lead.v < 0.3 && this.notch === 8 && this.route[lead.segment].grade > 0
      ? this.slow + 1 : 0
    if (this.slow === 4 * hz && this.banker === 'none') {
      this.stalled = true
      this.events.push('stalled')
      if (this.config.banker !== 'off' && this.route.every(s => s.electrified)) this.couple()
    }
    return this
  }
}
