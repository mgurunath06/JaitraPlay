import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Train } from './physics'
import type { Frame, Input } from './run'

// Integrate constant curvature exactly. Alternate bends to keep the ghat on the hillside.
export function alignment(train: Train) {
  const start = new T.Vector3()
  let angle = 0, offset = 0
  const spans = train.route.map((s,i) => {
    const origin = start.clone(), yaw = angle, base = offset
    const curvature = s.radius ? (i % 2 ? 1 : -1) / s.radius : 0
    function sample(x: number) {
      const d = x - base, a = yaw + d * curvature
      const chord = curvature ? 2 * Math.sin(d * curvature / 2) / curvature : d
      const p = origin.clone().add(new T.Vector3(-Math.sin((yaw+a)/2)*chord, d*s.grade, -Math.cos((yaw+a)/2)*chord))
      const cant = Math.sign(curvature) * .074 * Math.max(0,Math.min(1,d/30,(s.length-d)/30))
      const q = new T.Quaternion().setFromEuler(new T.Euler(Math.atan(s.grade),a,cant,'YXZ'))
      return { p,q,s }
    }
    offset += s.length
    start.copy(sample(offset).p)
    angle += curvature * s.length
    return sample
  })
  return (x: number) => spans[train.ends.findIndex(end => x < end)]?.(x) ?? spans[spans.length-1](x)
}

function grain(amount: number) {
  const data = new Uint8Array(128*128*4)
  for (let i=0;i<data.length;i+=4) {
    const n = Math.random()*amount
    data.set([255-n*.72,255-n*.9,255-n,255],i)
  }
  const map = new T.DataTexture(data,128,128)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = map.needsUpdate = true
  map.minFilter = T.LinearMipmapLinearFilter
  return map
}

export function buildScene(train: Train) {
  const scene = new T.Scene(), at = alignment(train)
  const ghat = train.route.some(s=>s.summit), coast = train.route.some(s=>s.wet)
  const sand = !train.route[0].electrified
  const haze = coast ? 0xadc1ca : sand ? 0xffe0ad : 0xc4e1ee
  scene.fog = new T.FogExp2(haze,.0029)
  scene.background = new T.Color(haze)
  const sun = new T.DirectionalLight(0xffedcc,coast ? 1.8 : 3.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,far:250})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = .025
  scene.add(sun,sun.target,new T.HemisphereLight(0xdcefff,0x978467,1.65))
  const steel = 0x52616a, black = 0x20252a, rust = 0x91492c, white = 0xeee8d6
  const dust = grain(45), gravel = grain(185), landscape = grain(81)
  landscape.repeat.set(22,3)
  const foliage = grain(151)
  foliage.repeat.set(3,2)
  const cube = new T.BoxGeometry(), rock = new T.IcosahedronGeometry(1,2)
  const wheel = new T.CylinderGeometry(.49,.49,2.05,24).rotateZ(Math.PI/2)
  const materials = new Map<number,T.MeshStandardMaterial>()
  function paint(color: number) {
    let m = materials.get(color)
    if (!m) {
      const metal = [steel,black,rust,white,0xc72b24,0x205ba6,0x163444].includes(color)
      const map = metal ? dust : [0x817970,0xb5aa97,0x484748].includes(color) ? gravel :
        [0x35622a,0x568935,0x284b28].includes(color) ? foliage : landscape
      const water = color===0x388292 || color===0x368797
      m = new T.MeshStandardMaterial({color,map,bumpMap:map,bumpScale:metal?.012:.22,
        metalness:metal?.42:water?.24:.04,roughness:water?.17:color===0x163444?.09:metal?(coast?.21:.38):.86})
      materials.set(color,m)
    }
    return m
  }
  const chunks: {x:number,group:T.Group}[] = []
  const temp = new T.Object3D()
  for(let base=-800;base<train.length+600;base+=200) {
    const group = new T.Group()
    chunks.push({x:base+100,group})
    scene.add(group)
    const batches = new Map<number,T.Matrix4[]>()
    function put(color:number,x:number,lateral:number,y:number,w:number,h:number,l:number,tilt=0,round=false) {
      const {p,q} = at(x)
      temp.position.set(lateral,y,0).applyQuaternion(q).add(p)
      temp.quaternion.copy(q)
      temp.rotateX(tilt)
      temp.scale.set(w,h,l)
      temp.updateMatrix()
      const key = round ? -color : color
      if (!batches.has(key)) batches.set(key,[])
      batches.get(key)!.push(temp.matrix.clone())
    }
    for(let x=base;x<base+200;x+=5) {
      const {s}=at(x)
      put(0x817970,x,0,-.42,4.5,.54,5.06)
      for(let j=0;j<8;j++) put(0xb5aa97,x+j*.625-2.2,0,-.12,2.8,.16,.25)
      for(const side of [-1,1]) {
        put(rust,x,side*.87,0,.055,.15,5.02)
        put(steel,x,side*.87,.09,.075,.05,5.02)
        if(s.bridge) {
          put(steel,x,side*2.4,-1,.32,2,5.1)
          put(steel,x,side*2.4,1.4,.13,.16,5.1)
          put(steel,x,side*2.4,.7,.14,1.5,.14)
          put(rust,x,side*2.41,-1,.14,.18,5.3,x%10?.34:-.34)
        }
        if(s.tunnel) {
          put(0x484748,x,side*3.45,3,1,8,5.15)
          put(0x484748,x,0,7,8,1,5.15)
          if(!at(x-5).s.tunnel || !at(x+5).s.tunnel) {
            put(0xab9983,x,side*5,4,4,10,2)
            put(0xab9983,x,0,8,15,2,2)
          }
        }
      }
      if(s.electrified) {
        put(black,x,0,5.65,.035,.035,5.1)
        put(steel,x,0,6.26,.03,.03,5.1)
        if(x%40===0) {
          put(steel,x,-2.75,3,.18,7,.22)
          put(steel,x,-1,6.3,3.7,.12,.11)
          put(black,x,0,6,.06,.65,.06)
        }
      }
      if(s.bridge) {
        put(0x388292,x,0,-15,500,.5,6)
        if(x%30===0) put(0xb1aaa1,x,0,-8,4,14,3)
      } else {
        put(sand?0xe8ad5d:0x79883e,x,0,-1.1,16,1,5.24)
        for(const side of [-1,1]) {
          put(sand?0xefbd75:coast&&side===1?0x368797:0x879a40,x,side*109,-1.5,204,1,8.5)
          const n = Math.abs(Math.sin(x*71.3+side*5.2)*9375)%1
          if(x%20===0) {
            if(ghat||sand||(coast&&side<0)) put(sand?0xe8b06a:0x536939,x,side*(91+n*55),-6,56, sand?10+n*9:25+n*57,58,0,true)
            else if(!coast) put(x%60?0xbcb746:0x5b8736,x,side*46,-1,70,.3,19)
          }
          if(!sand && n>.28 && !(coast&&side===1)) {
            const a = side*(12+28*n), height=3+n*7
            put(0x674632,x,a,height/2-1,.35,height,.35)
            for(let j=0;j<8;j++) {
              const angle=j*2.4+x
              put([0x35622a,0x568935,0x284b28][j%3],x+Math.cos(angle)*2*n,
                a+Math.sin(angle)*2*n,height-1+Math.sin(j*7)*n,1.3+n,coast?.55:1+n*1.5,1+2*n,angle*.1,true)
            }
          }
        }
      }
      if(x>=train.length-300 && x<=train.length+40) {
        put(0xc7bba5,x,5.4,0,6,1.9,5.1)
        put(0xffcd34,x,2.6,.97,.16,.03,5.1)
      }
    }
    if(base===0) {
      put(0x47464a,100,0,-.07,85,.24,7)
      put(white,105,6,.6,.57,1.45,.42)
      put(0x9d592e,105,6,1.55,.26,.29,.26,0,true)
      put(0x209349,105,5.5,1.7,.6,.45,.05)
      for(let i=0;i<10;i++) put(i%2?black:0xffc025,96+i*.8,5,1,.14,.16,.81)
    }
    if(base===train.length) {
      put(0xf3be44,base-8,6,2.2,3,2.6,4)
      put(0xc44125,base-8,6,3.65,4,.35,5)
      put(black,base-8,4.45,2.6,.1,1.3,3)
      for(const [x,label] of [[base+16,train.route.at(-1)!.station!],[base-11,'CHAI']] as const) {
        for(const a of [3.4,7]) put(black,x,a,2,.09,3,.09)
        put(0xffcb24,x,5.2,3.5,4,1.2,.12)
        if(typeof document!=='undefined') {
          const canvas=document.createElement('canvas')
          canvas.width=512; canvas.height=128
          const ctx=canvas.getContext('2d')!
          ctx.fillStyle='#ffcb24'; ctx.fillRect(0,0,512,128)
          ctx.fillStyle='#151513'; ctx.font='bold 74px sans-serif'; ctx.textAlign='center'
          ctx.fillText(label.toUpperCase(),256,90,490)
          const sign=new T.Mesh(new T.PlaneGeometry(4,1.2),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas)}))
          const {p,q}=at(x)
          sign.position.set(5.2,3.5,.08).applyQuaternion(q).add(p)
          sign.quaternion.copy(q)
          group.add(sign)
        }
      }
    }
    for(const [key,list] of batches) {
      const mesh = new T.InstancedMesh(key<0?rock:cube,paint(Math.abs(key)),list.length)
      list.forEach((m,i)=>mesh.setMatrixAt(i,m))
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
  }

  const count = train.cars.length
  const shell = new RoundedBoxGeometry(3.22,3.22,22.6,3,.32)
  const lamp = new T.SpotLight(0xfff5cf,2400,130,.32,.55)
  const bulb = new T.MeshStandardMaterial({color:white,emissive:0xfff5bf})
  const vehicles = Array.from({length:count+2},(_,i)=>{
    const body = new T.Group()
    scene.add(body)
    const banker = i>=count, motor = banker || (!i && !train.engine.cars)
    const vb = !!train.engine.cars && !banker
    const diesel = motor && !banker && train.config.engine==='WDP4D'
    const color = banker?0x197347:diesel?0x205ba6:motor||vb?white:0xc72b24
    function part(parent:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,l:number) {
      const m = new T.Mesh(cube,paint(c))
      m.position.set(x,y,z)
      m.scale.set(w,h,l)
      m.castShadow = m.receiveShadow = true
      parent.add(m)
      return m
    }
    const hull = new T.Mesh(shell,paint(color))
    hull.position.y=2.68
    hull.castShadow=hull.receiveShadow=true
    body.add(hull)
    part(body,black,0,1,0,2.9,.42,22.8)
    part(body,steel,0,.82,0,2.1,.68,8)
    part(body,steel,0,4.29,0,2.55,.14,20)
    const hitch=part(body,black,0,.98,11.65,.38,.32,1.4)
    for(const side of [-1,1]) {
      part(body,vb?0x205ba6:motor?0xd94522:steel,side*1.61,1.8,0,.05,.55,22)
      part(body,white,side*1.64,2.14,0,.03,.055,21.8)
      part(body,black,side*1.61,3.75,0,.04,.055,21.8)
      if(typeof document!=='undefined') {
        const label=document.createElement('canvas')
        label.width=512
        label.height=64
        const ctx=label.getContext('2d')!
        ctx.fillStyle='#ffe3a1'
        ctx.fillRect(0,0,512,64)
        ctx.fillStyle='#152433'
        ctx.font='bold 46px sans-serif'
        ctx.textAlign='center'
        ctx.fillText(banker?'WAG-9':motor?'INDIAN RAILWAYS  ·  '+train.config.engine:
          (vb?'VANDE BHARAT':train.config.coaches[i-1].toUpperCase())+'  ·  '+(i+1),256,49,485)
        const plaque=new T.Mesh(new T.PlaneGeometry(3.1,.38),new T.MeshStandardMaterial({map:new T.CanvasTexture(label)}))
        plaque.rotation.y=side*Math.PI/2
        plaque.position.set(side*1.65,1.79,0)
        body.add(plaque)
      }
      for(let j=0;j<12;j++) {
        const z=j*1.56-8.58
        part(body,steel,side*1.615,2.94,z,.05,1.15,1.34)
        part(body,motor?black:0x163444,side*1.65,2.94,z,.04,.99,1.22)
        if(motor) for(let k=0;k<4;k++) part(body,steel,side*1.68,2.57+k*.23,z,.03,.045,1.24)
      }
      for(const z of [-10,10]) {
        part(body,steel,side*1.62,2.59,z,.05,2.64,1.04)
        part(body,0x163444,side*1.66,3,z,.04,.94,.82)
        part(body,white,side*1.69,2.16,z+.38,.05,.44,.04)
      }
      if(motor||!i) {
        part(body,black,side*.71,3.25,-11.31,1.35,1.19,.1)
        part(body,0x163444,side*.71,3.25,-11.38,1.22,1.02,.06)
        part(body,black,side*1.01,1.3,-11.42,.46,.46,.33)
        const light=part(body,white,side*.96,2.2,-11.34,.36,.22,.15)
        if(!i) light.material=bulb
        part(body,motor?0xd94522:0x205ba6,0,1.85,-11.31,2.95,.33,.08)
      }
    }
    if((motor&&!diesel)||(vb&&i%2===1)) {
      for(const z of [-1,1]) part(body,rust,0,4.91,z*1.15,.1,.11,2.6).rotation.x=-z*.5
      part(body,steel,0,5.54,0,1.82,.1,.16)
    } else for(const z of [-6,6]) part(body,steel,0,4.47,z,2,.32,3)
    if(!i) {
      body.add(lamp,lamp.target)
      lamp.position.set(0,2.4,-11.6)
      lamp.target.position.set(0,0,-48)
    }
    const bogies=[-8,8].map(()=>{
      const b=new T.Group()
      scene.add(b)
      part(b,black,0,.83,0,2.56,.46,3.6)
      for(const z of [-1.15,1.15]) {
        const axle=new T.Mesh(wheel,paint(steel))
        axle.position.set(0,.6,z)
        b.add(axle)
        for(const side of [-1,1]) part(b,steel,side*1.31,.65,z,.19,.4,.44)
      }
      return b
    })
    return {body,bogies,hitch}
  })
  const camera = new T.PerspectiveCamera(57,1,.08,1100)
  const sparks = new T.Group()
  const glow = new T.MeshBasicMaterial({color:0xffb729})
  for(let i=0;i<28;i++) {
    const spark=new T.Mesh(cube,glow)
    spark.scale.set(.04,.04,.25)
    sparks.add(spark)
  }
  scene.add(sparks)
  const rainGeometry = new T.BufferGeometry()
  const drops = new Float32Array(1800*6)
  for(let i=0;i<drops.length;i+=6) {
    const x=Math.random()*60-30,y=Math.random()*40-16,z=Math.random()*60-30
    drops.set([x,y,z,x+.05,y-.56,z],i)
  }
  rainGeometry.setAttribute('position',new T.BufferAttribute(drops,3))
  const rain=new T.LineSegments(rainGeometry,new T.LineBasicMaterial({color:0xe1f4ff,transparent:true,opacity:.36}))
  scene.add(rain)
  let paired=0, detached=0, tail=0
  function update(a:Frame,b:Frame,t:number,u:Input,time:number,lean:number) {
    const positions=b.x.map((v,i)=>T.MathUtils.lerp(a.x[i]??v,v,t))
    const x=positions[0]
    if(positions.length>count) {
      paired ||= time
      tail=positions[count]
    } else if(paired) detached ||= time
    const joining=paired && !detached && time-paired<3
    const focus=joining|| (detached && time-detached<3) ? tail : x
    for(const chunk of chunks) chunk.group.visible=Math.abs(chunk.x-focus)<850
    vehicles.forEach(({body,bogies,hitch},i)=>{
      const visible=i<count || !!paired && (!detached || time-detached<7)
      body.visible=visible
      for(const bogie of bogies) bogie.visible=visible
      if(!visible) return
      const front=i<count?positions[i]:tail-(i-count)*23.54-
        (detached?(time-detached)**2:Math.max(0,3-(time-paired))**2)
      const mid=front-11.77
      const {p,q,s}=at(mid)
      body.position.copy(p)
      body.quaternion.copy(q)
      body.rotateZ(s.radius?Math.sin(time*3+i)*.016*b.speed/45:0)
      hitch.position.z=11.65+T.MathUtils.clamp((b.forces[i]||0)/800,-.18,.18)
      bogies.forEach((bogie,j)=>{
        const point=at(mid+(j?8:-8))
        bogie.position.copy(point.p)
        bogie.quaternion.copy(point.q)
      })
    })
    const view=at(focus).s.tunnel?0:focus!==x?2:u.camera
    const [side,height,back,look]=[[0,3.5,-.2,60],[8,6,24,1],[26,4,-10,-13],[52,54,68,-22]][view]
    const anchor=at(focus-back)
    camera.position.set(side+lean*2,height,0).applyQuaternion(anchor.q).add(anchor.p)
    camera.lookAt(at(focus+look).p.add(new T.Vector3(0,view===0?2.6:2,0)))
    sun.target.position.copy(at(focus).p)
    sun.position.copy(sun.target.position).add(new T.Vector3(48,75,-32))
    lamp.visible=u.light
    bulb.emissive.setHex(u.light?0xfff5bf:0)
    sparks.visible=b.slip
    sparks.position.copy(vehicles[0].bogies[0].position)
    sparks.quaternion.copy(vehicles[0].bogies[0].quaternion)
    sparks.children.forEach((m,i)=>m.position.set((i%2?1:-1)*(1+Math.random()),.2+Math.random()*.65,Math.random()*4))
    rain.visible=coast
    rain.position.copy(camera.position)
    rain.position.y-=time*16%6
  }
  return {scene,camera,update}
}
