import { authority } from './corridor'
import { type Train, type Controls } from './physics'

export class Driver {
  readonly controls: Controls = { notch: 0, brake: 0, sand: true }
  private stop = 0
  done = false

  update(train: Train) {
    const { route, ends, cars } = train
    const { x, v, segment } = cars[0]
    const u = this.controls
    while (this.stop < route.length - 1 && !route[this.stop].station) this.stop++
    const distance = ends[this.stop] - x
    if (distance <= 0.5 || this.done) {
      u.notch = 0
      u.brake = 1
      if (cars.every(c => c.v < 0.01)) {
        if (this.stop === route.length - 1) this.done = true
        else this.stop++
      }
      return u
    }
    // Approach at 0.36 m/s² with a low-speed crawl for the last few metres.
    let target = Math.min(train.engine.limit, route[segment].limit) / 3.6
    for (let i = segment; i <= this.stop; i++) {
      const next = i === this.stop ? 0 : route[i + 1].limit / 3.6
      target = Math.min(target, Math.max(0.65, Math.sqrt(next * next + 0.72 * Math.max(0, ends[i] - x - 2))))
    }
    // Hold power to the governor on fast straights, then follow the braking curve.
    const cruise = route[segment].limit >= 200 && target === train.engine.limit / 3.6
    const { approach, speed } = authority(train)
    target = Math.min(target, approach, speed - (cruise ? .06 : .42))
    if (approach === 0) {
      u.notch = 0
      u.brake = 1
      return u
    }
    const error = target - v
    u.brake = error < -0.1 ? Math.min(1, -error * 0.75) : 0
    u.notch = error <= 0 ? 0 : cruise || route[segment].grade > 0 ? 8 : Math.min(8, Math.ceil(error * 6))
    // On the ruling gradient, notch 8 spins the sanded freight wheels.
    // Once helpers arrive hold all three just below the dry adhesion limit.
    if (train.config.engine === 'Freight' && train.banker === 'paired' && u.notch === 8)
      u.notch = 7
    return u
  }
}
