import * as T from 'three'

type Tile={x:number,z:number,arrays:[Float32Array,Float32Array,Float32Array,Uint16Array],split:number}
const range=3400
const detail=1500

export function valley(scene:T.Scene,place:string) {
  const tiles:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[]
  const pending:typeof tiles=[]
  let uploaded=0
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  const worker=typeof Worker==='undefined'?null:new Worker(new URL('./valley.worker.ts',import.meta.url),{type:'module'})
  let finish:()=>void
  const ready=new Promise<void>(resolve=>{finish=resolve})
  // This hidden mesh gives compileAsync the same material and vertex attributes
  // even before the worker has delivered a tile.
  const prototype=new T.Mesh(new T.BufferGeometry(),material)
  prototype.geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(0),3))
  prototype.visible=false
  scene.add(prototype)
  if(worker) {
    worker.onmessage=({data}:MessageEvent<Tile[]|null>)=>{
      if(!data) {
        worker.terminate()
        finish()
        return
      }
      for(const {x,z,arrays,split} of data) {
        const geometry=new T.BufferGeometry()
        geometry.setAttribute('position',new T.BufferAttribute(arrays[0],3))
        geometry.setAttribute('color',new T.BufferAttribute(arrays[1],3))
        geometry.setAttribute('normal',new T.BufferAttribute(arrays[2],3))
        geometry.setIndex(new T.BufferAttribute(arrays[3],1))
        geometry.userData.split=split
        const tile=new T.Mesh(geometry,material)
        tile.position.set(x,0,z)
        tile.updateMatrix()
        tile.matrixAutoUpdate=false
        pending.push(tile)
      }
    }
    worker.onerror=()=>{worker.terminate();finish()}
    worker.postMessage(place)
  } else finish!()
  function show(eye:T.Vector3,budget=2) {
    while(uploaded<tiles.length) tiles[uploaded++].frustumCulled=true
    // Admit the nearest meshes first. Both LODs share one index upload.
    for(;budget>0;budget--) {
      let best=-1,distance=range**2
      for(let i=0;i<pending.length;i++) {
        const d=pending[i].position.distanceToSquared(eye)
        if(d<distance) {best=i;distance=d}
      }
      if(best<0) break
      const tile=pending[best]
      pending[best]=pending[pending.length-1]
      pending.pop()
      tile.frustumCulled=false
      tiles.push(tile)
      scene.add(tile)
    }
    for(const tile of tiles) {
      const distance=tile.position.distanceToSquared(eye)
      tile.visible=distance<range**2
      const {geometry}=tile
      const split=geometry.userData.split
      const start=distance<detail**2?0:split
      geometry.setDrawRange(start,start===0?split:geometry.index!.count-split)
    }
  }
  show.ready=ready
  show.dispose=()=>{
    worker?.terminate()
    finish()
    for(const tile of pending) tile.geometry.dispose()
    pending.length=0
  }
  return show
}
