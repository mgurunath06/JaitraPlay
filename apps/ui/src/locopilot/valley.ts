import * as T from 'three'
import terrain from './terrain.json'

// Local east and forward coordinates, 50 m GLO-30 samples in 800 m tiles.
// Both levels retain every perimeter vertex so neighbouring levels meet.
export function valley(scene:T.Scene,place:string) {
  const rows=terrain[place as keyof typeof terrain] ?? terrain.Plains
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  const color=new T.Color()
  const tiles:T.LOD[]=[]
  for(let j=0;j<rows.length-1;j+=16) {
    for(let i=0;i<rows[0].length/2-1;i+=16) {
      const w=Math.min(16,rows[0].length/2-1-i), h=Math.min(16,rows.length-1-j)
      const tile=new T.LOD()
      tile.position.set(i*50-2800,0,3600-j*50)
      const positions=[],colors=[]
      for(let z=0;z<=h;z++) for(let x=0;x<=w;x++) {
        const row=rows[j+z], k=2*(i+x)
        positions.push(x*50-400,row[k],400-z*50)
        color.setHex(row[k+1])
        colors.push(color.r,color.g,color.b)
      }
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
      geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      for(const step of [1,4]) {
        const mesh=step===1?geometry:new T.BufferGeometry()
        mesh.attributes=geometry.attributes
        const indices:number[]=[]
        for(let z=0;z<h;z+=step) for(let x=0;x<w;x+=step) {
          const a=z*(w+1)+x, b=a+step, d=a+step*(w+1), c=d+step
          if(step===1 || (x>0 && z>0 && x+step<w && z+step<h)) {
            indices.push(a,b,c,a,c,d)
          } else {
            const center=(a+c)/2
            for(const [start,end,edge] of [[a,b,z===0],[b,c,x+step===w],[c,d,z+step===h],[d,a,x===0]] as const) {
              const count=edge?step:1, stride=(end-start)/count
              for(let n=0;n<count;n++) indices.push(center,start+n*stride,start+(n+1)*stride)
            }
          }
        }
        mesh.setIndex(indices)
        if(step===1) mesh.computeVertexNormals()
        tile.addLevel(new T.Mesh(mesh,material),step===1?0:1500)
      }
      tiles.push(tile)
      scene.add(tile)
    }
  }
  return (eye:T.Vector3)=>{
    for(const tile of tiles) tile.visible=tile.position.distanceToSquared(eye)<3400**2
  }
}
