import { compare } from './whatif'

self.onmessage = ({data}) => {
  const result=compare(data.config,data.actual,value=>self.postMessage({value,done:false}))
  self.postMessage({value:result,done:true})
}
