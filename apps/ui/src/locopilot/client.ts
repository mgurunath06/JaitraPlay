import type { Config } from './data'
import type { compare, Trip } from './whatif'

export function whatIf(config: Config, actual?: Trip) {
  return new Promise<ReturnType<typeof compare>>((resolve, reject) => {
    const worker = new Worker(new URL('./whatif.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = e => { worker.terminate(); resolve(e.data) }
    worker.onerror = e => { worker.terminate(); reject(new Error(e.message)) }
    worker.postMessage({ config, actual })
  })
}
