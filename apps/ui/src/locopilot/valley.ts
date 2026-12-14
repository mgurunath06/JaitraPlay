import * as T from 'three'

type Tile={x:number,z:number,arrays:[Float32Array,Float32Array,Float32Array,Uint16Array,Uint16Array]}

export function valley(scene:T.Scene,place:string) {
  const tiles:T.LOD[]=[],pending:Tile[]=[]
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  const worker=typeof Worker==='undefined'?null:new Worker(new URL('./valley.worker.ts',import.meta.url),{type:'module'})
  if(worker) {
    worker.onmessage=({data}:MessageEvent<Tile|null>)=>{
      if(data) pending.push(data)
      else worker.terminate()
    }
    worker.postMessage(place)
  }
  function show(eye:T.Vector3) {
    // Admit at most four 17 x 17 tiles per frame, nearest first.
    for(let budget=4;budget>0;budget--) {
      let best=-1,distance=3400**2
      for(let i=0;i<pending.length;i++) {
        const tile=pending[i]
        const d=(tile.x-eye.x)**2+(tile.z-eye.z)**2
        if(d<distance) {best=i;distance=d}
      }
      if(best<0) break
      const {x,z,arrays}=pending[best]
      pending[best]=pending[pending.length-1]
      pending.pop()
      const tile=new T.LOD()
      tile.position.set(x,0,z)
      const attributes={position:new T.BufferAttribute(arrays[0],3),
        color:new T.BufferAttribute(arrays[1],3),normal:new T.BufferAttribute(arrays[2],3)}
      for(let i=0;i<2;i++) {
        const geometry=new T.BufferGeometry()
        geometry.attributes=attributes
        geometry.setIndex(new T.BufferAttribute(arrays[i+3],1))
        tile.addLevel(new T.Mesh(geometry,material),i?1500:0)
      }
      tiles.push(tile)
      scene.add(tile)
    }
    for(const tile of tiles) tile.visible=tile.position.distanceToSquared(eye)<3400**2
  }
  show.dispose=()=>worker?.terminate()
  return show
}
