import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { feel } from './feel'
import type { Train } from './physics'
import type { alignment } from './scene'
import { crossings, segmentAt } from './trackside'

type Kind='bird'|'cow'|'goat'|'lady'|'man'|'guard'
type Actor={kind:Kind,x:number,lateral:number,y:number,phase:number,side:number,react:number,p:T.Vector3,q:T.Quaternion}

function shape(...parts:[color:number,x:number,y:number,z:number,w:number,h:number,l:number][]) {
  const boxes=parts.map(([color,x,y,z,w,h,l])=>{
    const box=new T.BoxGeometry(w,h,l).translate(x,y,z)
    const rgb=new T.Color(color),colors=new Float32Array(box.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3) rgb.toArray(colors,i)
    box.setAttribute('color',new T.BufferAttribute(colors,3))
    return box
  })
  const merged=mergeGeometries(boxes)
  for(const box of boxes) box.dispose()
  return merged
}
const skin=0x9a6644,hair=0x17110e
function person(top:number,bottom:number,skirt:number) {
  return shape([bottom,0,.45,0,skirt,.9,.3],[top,0,1.18,0,.46,.6,.28],[skin,0,1.63,0,.24,.28,.24],
    [hair,0,1.74,.05,.27,.16,.26],[top,-.29,1.2,0,.12,.56,.14])
}
function beast(coat:number,patch:number) {
  return shape([coat,0,1.05,0,.62,.7,1.55],[patch,0,1.2,.3,.64,.42,.6],[coat,0,1.42,-1,.34,.4,.62],
    [hair,0,1.3,-1.32,.26,.22,.12],[0xe8dcc0,-.2,1.72,-.9,.07,.3,.07],[0xe8dcc0,.2,1.72,-.9,.07,.3,.07],
    ...[-.2,.2].flatMap(x=>[-.6,.6].map(z=>[coat,x,.36,z,.15,.74,.16] as [number,number,number,number,number,number,number])))
}

export function wildlife(scene:T.Scene,train:Train,at:ReturnType<typeof alignment>) {
  const actors:Actor[]=[]
  const coast=train.route.some(s=>s.wet),elevated=!!train.route[0].standard||!!train.route[0].guideway
  function add(kind:Kind,x:number,lateral:number,y:number) {
    const {p,q}=at(x)
    actors.push({kind,x,lateral,y,phase:Math.abs(Math.sin(x*12.9+lateral*7.7)*437)%1,side:Math.sign(lateral)||1,react:Infinity,p,q})
  }
  const roads=crossings(train)
  const open=(x:number)=>{
    const s=segmentAt(train,x)
    return !s.tunnel&&!s.bridge&&roads.every(road=>Math.abs(road-x)>25)
  }
  for(let x=150;x<train.length-320;x+=260)
    if(open(x)&&segmentAt(train,x).electrified) for(let i=0;i<7;i++) add('bird',x+i*1.15,0,6.3)
  if(!elevated) for(let x=230,n=0;x<train.length-320;x+=330,n++)
    if(open(x)) for(let i=0;i<3;i++) add(n%2?'goat':'cow',x+i*3.4,coast?-11-i:6.2+i*1.3,-.82)
  for(const road of roads) {
    add('guard',road+5,5.6,-.1)
    for(let i=0;i<3;i++) add(i%2?'man':'lady',road-2.5+i*2.2,6.8+i*.5,.02)
  }
  for(let i=0;i<14;i++) add(i%2?'man':'lady',train.length-225+i*15,4.4+i%3,.96)

  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.85})
  const geometry:Record<Kind|'wing'|'arm'|'flag',T.BufferGeometry>={
    bird:shape([0x2b2f36,0,.1,0,.11,.13,.3],[0x3b424c,0,.19,-.16,.1,.1,.12]),
    wing:shape([0x39404a,.2,.13,0,.4,.025,.19]),
    cow:beast(0xe9e2d3,0x8b5a36),goat:beast(0x4b3a2e,0xd8cdb8),
    lady:person(0xe0447c,0xf08a2c,.5),man:person(0x3f86cf,0x3b4658,.36),guard:person(0xf4f1e6,0x2c4670,.36),
    arm:shape([skin,0,.28,0,.11,.56,.12]),flag:shape([0x6b4a2b,0,.8,0,.04,.75,.04],[0x1fa550,.28,1.02,0,.54,.36,.03]),
  }
  const meshes=Object.fromEntries(Object.entries(geometry).map(([name,shape])=>{
    const size=name==='wing'?2*actors.filter(a=>a.kind==='bird').length:
      name==='arm'?actors.filter(a=>['lady','man','guard'].includes(a.kind)).length:
      actors.filter(a=>a.kind===(name==='flag'?'guard':name)).length
    const mesh=new T.InstancedMesh(shape,material,Math.max(1,size))
    mesh.count=0
    mesh.frustumCulled=false
    mesh.castShadow=name!=='wing'&&name!=='flag'
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    return [name,mesh]
  })) as unknown as Record<keyof typeof geometry,T.InstancedMesh>
  const all=Object.values(meshes)
  const body=new T.Object3D(),limb=new T.Object3D()
  function push(mesh:T.InstancedMesh,part:T.Object3D) {
    part.updateMatrix()
    if(part===limb) part.matrix.premultiply(body.matrix)
    mesh.setMatrixAt(mesh.count++,part.matrix)
    mesh.instanceMatrix.needsUpdate=true
  }
  function horn(x:number,time:number) {
    for(const actor of actors) {
      const ahead=actor.x-x
      if(ahead<-5||ahead>feel.hornReach||(actor.kind!=='bird'&&actor.kind!=='cow'&&actor.kind!=='goat'&&time-actor.react>0&&time-actor.react<7)) continue
      if((actor.kind==='bird'||actor.kind==='cow'||actor.kind==='goat')&&actor.react!==Infinity) continue
      actor.react=time+.15+actor.phase*.7
    }
  }
  function update(focus:number,time:number) {
    for(const mesh of all) mesh.count=0
    for(const actor of actors) {
      if(Math.abs(actor.x-focus)>330) continue
      const {kind,phase,side}=actor
      const t=Math.max(0,time-actor.react)
      if(kind==='bird'&&t>9) continue
      const walk=kind==='cow'||kind==='goat'?Math.min(9,t*.95):0
      const fly=kind==='bird'?t:0
      body.position.set(actor.lateral+side*walk+(phase>.5?1:-1)*fly*(2.5+phase*3),
        actor.y+fly*(1.8+phase)+(walk&&walk<9?Math.abs(Math.sin(time*6+phase*6))*.05:0),-fly*3).applyQuaternion(actor.q).add(actor.p)
      body.quaternion.copy(actor.q)
      body.scale.setScalar(kind==='goat'?.56:1)
      if(kind==='bird') {
        body.rotateY(fly?(phase>.5?-1:1)*.9:(phase>.5?1.57:-1.57))
        push(meshes.bird,body)
        for(let s=-1;s<=1;s+=2) {
          limb.position.set(0,fly?0:-.02,0)
          limb.rotation.set(0,s<0?Math.PI:0,fly?Math.sin(time*24+phase*6)*.8:-1.25)
          push(meshes.wing,limb)
        }
        continue
      }
      if(kind==='cow'||kind==='goat') {
        // Geometry faces down the line. Turn it away from the rails to walk off.
        body.rotateY(t?-side*Math.min(1.5,t*2)-(1-Math.min(1,t))*phase:phase*6+Math.sin(time*.3+phase*9)*.1)
        push(meshes[kind],body)
        continue
      }
      const waving=t>0&&t<7
      body.rotateY(waving?side*1.1:phase*4)
      push(meshes[kind],body)
      const raised=waving?2.55+Math.sin(time*9+phase*6)*.45:kind==='guard'?1.5:3.1
      limb.position.set(.3,1.42,0)
      limb.rotation.set(0,0,waving?Math.PI-raised:-raised)
      push(meshes.arm,limb)
      if(kind==='guard') push(meshes.flag,limb)
    }
  }
  return {update,horn,material,actors}
}