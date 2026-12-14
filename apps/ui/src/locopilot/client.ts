import type { Config } from './data'
import type { Comparison, Trip } from './whatif'

export function whatIf(config: Config, actual?: Trip) {
  return new Promise<Comparison>((resolve, reject) => {
    const worker = new Worker(new URL('./whatif.worker.ts', import.meta.url), { type: 'module' })
    let latest:Comparison|undefined
    function finish() {
      clearTimeout(deadline)
      worker.terminate()
      if(latest) resolve(latest)
      else if(actual) resolve({results:[{label:'original',config,...actual}],lesson:'You reached the station!'})
      else reject(new Error('No replay available'))
    }
    // Keep the final 300 ms of the arrival animation free for presentation.
    const deadline=actual?setTimeout(finish,1500):undefined
    worker.onmessage=({data})=>{
      latest=data.value
      if(data.done) finish()
    }
    worker.onerror=finish
    worker.postMessage({ config, actual })
  })
}
