import { BufferAttribute, BufferGeometry } from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

const store='geometry'
let database:Promise<IDBDatabase|undefined>|undefined
function open() {
  database??=new Promise(resolve=>{
    if(typeof indexedDB==='undefined') return resolve(undefined)
    const request=indexedDB.open('locopilot-assets',1)
    request.onupgradeneeded=()=>request.result.createObjectStore(store)
    request.onsuccess=()=>resolve(request.result)
    request.onerror=request.onblocked=()=>resolve(undefined)
  })
  return database
}

type Attribute={array:BufferAttribute['array'],itemSize:number,normalized:boolean}
type Geometry={attributes:[string,Attribute][],index:Attribute|null}
type Decode=(buffer:ArrayBuffer,config:object)=>Promise<BufferGeometry>
// Three r180's GLTF extension calls the loader's decodeGeometry via decodeDracoFile.
const decode=(DRACOLoader.prototype as DRACOLoader & {decodeGeometry:Decode}).decodeGeometry

export class CachedDracoLoader extends DRACOLoader {
  async decodeGeometry(buffer:ArrayBuffer,config:object) {
    const db=await open().catch(()=>undefined)
    if(!db||!crypto.subtle) return decode.call(this,buffer,config)
    const hash=await crypto.subtle.digest('SHA-256',buffer)
    const key=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')+JSON.stringify(config)
    const cached=await new Promise<Geometry|undefined>(resolve=>{
      const request=db.transaction(store).objectStore(store).get(key)
      request.onsuccess=()=>resolve(request.result as Geometry|undefined)
      request.onerror=()=>resolve(undefined)
    }).catch(()=>undefined)
    if(cached) {
      const geometry=new BufferGeometry()
      const attribute=({array,itemSize,normalized}:Attribute)=>new BufferAttribute(array,itemSize,normalized)
      for(const [name,value] of cached.attributes) geometry.setAttribute(name,attribute(value))
      if(cached.index) geometry.setIndex(attribute(cached.index))
      return geometry
    }
    const geometry=await decode.call(this,buffer,config)
    const data=({array,itemSize,normalized}:Attribute)=>({array,itemSize,normalized})
    try {
      db.transaction(store,'readwrite').objectStore(store).put({
        attributes:Object.entries(geometry.attributes).map(([name,value])=>[name,data(value as BufferAttribute)]),
        index:geometry.index&&data(geometry.index),
      } satisfies Geometry,key)
    } catch { /* Storage is optional. */ }
    return geometry
  }
}
