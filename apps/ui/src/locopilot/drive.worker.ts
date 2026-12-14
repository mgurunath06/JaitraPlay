import { Run, type Input } from './run'
import { hz } from './physics'
import type { Config } from './data'

import { newTrace, sample } from './trace'
let run: Run
let last = 0, pending = 0
self.onmessage = ({ data }: MessageEvent<{ config?: Config, input: Input }>) => {
  if (data.config) {
    run = new Run(data.config)
    const trace = newTrace(data.config.banker === 'paired')
    last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      pending += Math.min(100, now - last) * hz / 1000
      last = now
      while (pending >= 1) {
        const tick = run.train.ticks
        run.step()
        if (tick !== run.train.ticks) sample(trace, run.train)
        pending--
      }
      const frame=run.frame()
      self.postMessage({ ...frame, trace: run.done ? trace : undefined },
        {transfer:[frame.x.buffer,frame.forces.buffer]})
      if (run.done) clearInterval(timer)
    }, 1000 / 30)
  }
  run.change(data.input)
}
