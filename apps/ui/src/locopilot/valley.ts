import * as T from 'three'

const range=3400, detail=1500, side=17, vertices=side**2
const indices:number[]=[]
for(const step of [1,4]) for(let z=0;z<16;z+=step) for(let x=0;x<16;x+=step) {
  const a=z*side+x, b=a+step, d=a+step*side, c=d+step
  if(step===1 || (x>0&&z>0&&x+step<16&&z+step<16)) indices.push(a,b,c,a,c,d)
  else {
    const center=(a+c)/2
    for(const [start,end,edge] of [[a,b,z===0],[b,c,x+step===16],[c,d,z+step===16],[d,a,x===0]] as const) {
      const count=edge?step:1, stride=(end-start)/count
      for(let n=0;n<count;n++) indices.push(center,start+n*stride,start+(n+1)*stride)
    }
  }
}
const split=16*16*6
type Tile={i:number,x:number,z:number,last:number,distance:number,mesh?:T.Mesh}

export function valley(scene:T.Scene,place:string) {
  const tiles:Tile[]=[]
  const candidates:Tile[]=[]
  const indexBuffer=new T.Uint16BufferAttribute(indices,1)
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  const request=new AbortController()
  let data:DataView|undefined
  let started=false
  const station=['Plains','Igatpuri','Konkan','Desert','Speed track','Ahmedabad','Coonoor','Araku'].includes(place)?place:'Plains'
  function start() {
    if(started || typeof document==='undefined') return
    started=true
    const file='terrain-'+station.toLowerCase().replaceAll(' ','-')+'.bin'
    void fetch('./locopilot/'+file,{signal:request.signal}).then(response=>{
      if(!response.ok) throw Error(file)
      return response.arrayBuffer()
    }).then(buffer=>{
      if(request.signal.aborted) return
      const view=new DataView(buffer)
      const columns=view.getUint16(0,true), intervals=view.getUint16(2,true),rows=Math.ceil(intervals/16)
      if(buffer.byteLength!==4+columns*rows*vertices*8) throw Error(file)
      data=view
      for(let j=0;j<rows;j++) for(let i=0;i<columns;i++) {
        tiles.push({i:j*columns+i,x:i*800-2800,z:3600-j*800,last:Math.min(16,intervals-j*16),distance:0})
      }
      performance.mark('locopilot:terrain-loaded')
    }).catch(error=>{
      if(!request.signal.aborted) console.warn('Loco Pilot terrain unavailable',error)
    })
  }
  function mesh(tile:Tile,source:DataView) {
    const positions=new Float32Array(vertices*3),colors=new Float32Array(vertices*3),normals=new Int8Array(vertices*3)
    const color=new T.Color()
    let offset=4+tile.i*vertices*8
    for(let z=0;z<side;z++) for(let x=0;x<side;x++) {
      const index=3*(z*side+x)
      positions[index]=x*50-400
      positions[index+1]=source.getInt16(offset,true)
      positions[index+2]=400-Math.min(z,tile.last)*50
      color.setRGB(source.getUint8(offset+2)/255,source.getUint8(offset+3)/255,source.getUint8(offset+4)/255,T.SRGBColorSpace)
      color.toArray(colors,index)
      for(let axis=0;axis<3;axis++) normals[index+axis]=source.getInt8(offset+5+axis)
      offset+=8
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(positions,3))
    geometry.setAttribute('color',new T.BufferAttribute(colors,3))
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3,true))
    geometry.setIndex(indexBuffer)
    const object=new T.Mesh(geometry,material)
    object.position.set(tile.x,0,tile.z)
    object.updateMatrix()
    object.matrixAutoUpdate=false
    scene.add(object)
    return object
  }
  function show(eye:T.Vector3,budget=2,low=false) {
    if(!budget) return
    start()
    if(!data) return
    candidates.length=0
    for(const tile of tiles) {
      const distance=(tile.x-eye.x)**2+(tile.z-eye.z)**2
      if(tile.mesh) {
        tile.mesh.visible=distance<range**2
        const near=!low&&distance<detail**2
        tile.mesh.geometry.setDrawRange(near?0:split,near?split:indices.length-split)
      } else if(distance<range**2) {
        tile.distance=distance
        candidates.push(tile)
      }
    }
    if(candidates.length>1) candidates.sort((a,b)=>a.distance-b.distance)
    for(let i=0;i<Math.min(budget,candidates.length);i++) {
      const tile=candidates[i]
      tile.mesh=mesh(tile,data)
      const near=!low&&tile.distance<detail**2
      tile.mesh.geometry.setDrawRange(near?0:split,near?split:indices.length-split)
    }
  }
  show.dispose=()=>{
    request.abort()
    material.dispose()
  }
  show.material=material
  return show
}
