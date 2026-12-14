import { compare } from './whatif'

self.onmessage = e => self.postMessage(compare(e.data.config, e.data.actual))
