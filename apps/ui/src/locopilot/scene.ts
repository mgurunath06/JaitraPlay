import * as T from 'three'
import { fleet, detail } from './stock'
import terrainData from './terrain.json'
import { aspect, block, occupied, traffic } from './corridor'
import { Train } from './physics'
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

export function grain(amount: number) {
  const data = new Uint8Array(128*128*4)
  for (let i=0;i<data.length;i+=4) {
    const n = (Math.random()*.65+.35*Math.sin(i%512*.017)**8)*amount
    data.set([255-n*.72,255-n*.9,255-n,255],i)
  }
  const map = new T.DataTexture(data,128,128)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = map.needsUpdate = true
  map.minFilter = T.LinearMipmapLinearFilter
  return map
}

export function buildScene(train: Train, replayTracks=0) {
  const scene = new T.Scene(), at = alignment(train)
  const ghat = train.route.some(s=>s.summit), coast = train.route.some(s=>s.wet)
  const sand = !train.route[0].electrified
  const place=train.route.at(-1)?.station ?? ''
  const rows=terrainData[place as keyof typeof terrainData] ?? terrainData.Plains
  const elevated=!!train.route[0].standard
  const signals:{x:number,lights:T.Mesh[]}[]=[]
  const satellite=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  const haze = coast ? 0xadc1ca : sand ? 0xffe0ad : 0xc4e1ee
  scene.fog = new T.FogExp2(haze,ghat?.002:coast?.002:.0016)
  scene.background = new T.Color(haze)
  scene.add(new T.HemisphereLight(0xdcefff,0x978467,1.45))
  const steel = 0x52616a, black = 0x20252a, rust = 0x91492c, white = 0xeee8d6
  const dust = grain(45), gravel = grain(185), landscape = grain(81)
  landscape.repeat.set(22,3)
  const foliage = grain(151)
  foliage.repeat.set(3,2)
  const cube = new T.BoxGeometry(), rock = new T.IcosahedronGeometry(1,1)
  const materials = new Map<number,T.MeshStandardMaterial>()
  function paint(color: number) {
    let m = materials.get(color)
    if (!m) {
      const metal = [steel,black,rust,white,0xc72b24,0x205ba6,0x163444].includes(color)
      const map = color===rust ? gravel : metal ? dust : [0x817970,0xb5aa97,0x484748].includes(color) ? gravel :
        [0x35622a,0x568935,0x284b28].includes(color) ? foliage : landscape
      const water = color===0x388292 || color===0x368797
      m = new T.MeshStandardMaterial({color,map,bumpMap:map,bumpScale:metal?.012:.22,
        metalness:metal?.42:water?.24:.04,roughness:water?.17:coast&&color===steel?.12:color===0x163444?.09:metal?(coast?.21:.38):.86})
      materials.set(color,m)
    }
    return m
  }
  const plants:{group:T.Group,trees:T.Matrix4[],bushes:T.Matrix4[],fallback:T.InstancedMesh[]}[]=[]
  const blades=new T.BufferGeometry()
  const vertices:number[]=[]
  for(let i=0;i<32;i++) {
    const x=Math.sin(i*42)*.62,z=Math.cos(i*29)*.97
    vertices.push(x-.028,0,z,x+.028,0,z,x+.12,.32+.24*Math.sin(i),z+.08)
  }
  blades.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  blades.computeVertexNormals()
  const grass=0x758336
  paint(grass).side=T.DoubleSide
  const chunks: {x:number,group:T.Group}[] = []
  const temp = new T.Object3D()
  for(let base=-800;base<train.length+600;base+=200) {
    const group = new T.Group()
    const trees:T.Matrix4[]=[],bushes:T.Matrix4[]=[],fallback:T.InstancedMesh[]=[]
    plants.push({group,trees,bushes,fallback})
    chunks.push({x:base+100,group})
    scene.add(group)
    // Sample a continuous height field in track coordinates at shared chunk edges.
    for(const side of [-1,1]) {
      const terrain=new T.PlaneGeometry(1,1,48,40)
      const pos=terrain.attributes.position
      const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3)
      terrain.setAttribute('color',colors)
      const color=new T.Color()
      for(let row=0;row<=40;row++) {
        const x=base+row*5-2.5
        const {p,q}=at(x)
        const yaw=new T.Euler().setFromQuaternion(q,'YXZ').y
        const r=T.MathUtils.clamp(x/50,0,rows.length-1)
        const lo=rows[Math.floor(r)],hi=rows[Math.ceil(r)]
        const height=(i:number)=>T.MathUtils.lerp(lo[i],hi[i],r%1)
        for(let col=0;col<=48;col++) {
          const d=col<=8?5+col*5:45+(col-8)*8.875
          const u=8+side*d/50
          const j=Math.floor(u)*2
          const relief=T.MathUtils.lerp(height(j),height(Math.min(32,j+2)),u%1)-height(16)
          const h=(elevated?-10:coast&&side>0?-16:-.82)+relief*T.MathUtils.smoothstep(d,40,108)
          const index=row*49+col
          color.setHex(lo[Math.round(u)*2+1])
          colors.setXYZ(index,color.r,color.g,color.b)
          pos.setXYZ(index,p.x+Math.cos(yaw)*side*d,p.y+h,p.z-Math.sin(yaw)*side*d)
        }
      }
      // Pack near and far triangles together for two draw calls per side.
      const indices=terrain.index!.array
      const source=indices.slice()
      for(let row=0;row<40;row++) {
        const start=row*288
        indices.set(source.subarray(start,start+48),row*48)
        indices.set(source.subarray(start+48,start+288),40*48+row*240)
      }
      terrain.addGroup(0,40*48,0)
      terrain.addGroup(40*48,40*240,1)
      if(side>0) {
        const index=terrain.index!.array
        for(let i=0;i<index.length;i+=3) {
          const first=index[i]
          index[i]=index[i+1]
          index[i+1]=first
        }
      }
      terrain.computeVertexNormals()
      const ground=paint(sand?0xe8b06a:ghat?0x586a36:0x879a40)
      ground.side=T.DoubleSide
      const hill=new T.Mesh(terrain,[ground,satellite])
      hill.receiveShadow=true
      group.add(hill)
    }
    const batches = new Map<number,T.Matrix4[]>()
    function put(color:number,x:number,lateral:number,y:number,w:number,h:number,l:number,tilt=0,round=false,roll=0,yaw=0) {
      const {p,q} = at(x)
      temp.position.set(lateral,y,0).applyQuaternion(q).add(p)
      temp.quaternion.copy(q)
      temp.rotateX(tilt)
      temp.rotateZ(roll)
      if(yaw) temp.rotateY(yaw)
      temp.scale.set(w,h,l)
      temp.updateMatrix()
      const key = round ? -color : color
      if (!batches.has(key)) batches.set(key,[])
      batches.get(key)!.push(temp.matrix.clone())
    }
    function board(x:number,label:string,y=2.6,lane=2.7) {
      put(steel,x,lane,y/2,.09,y,.09)
      put(0xffcb24,x,lane,y,1.55,.8,.1)
      if(typeof document==='undefined') return
      const canvas=document.createElement('canvas')
      canvas.width=256; canvas.height=128
      const ctx=canvas.getContext('2d')!
      ctx.fillStyle='#ffcb24'; ctx.fillRect(0,0,256,128)
      ctx.fillStyle='#151513'; ctx.font='bold 84px sans-serif'; ctx.textAlign='center'
      ctx.fillText(label,128,95,245)
      const sign=new T.Mesh(new T.PlaneGeometry(1.55,.8),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas)}))
      const {p,q}=at(x)
      sign.position.set(lane,y,.06).applyQuaternion(q).add(p)
      sign.quaternion.copy(q)
      group.add(sign)
    }
    for(let x=base;x<base+200;x+=5) {
      const {s}=at(x)
      const four=!replayTracks && (place==='Plains'||(ghat&&x<900))
      const lanes=Array.from({length:Math.max(2,replayTracks)},(_,i)=>-6*i)
      const slope=(lane:number)=>{
        if(replayTracks||!ghat||lane>=-6) return 0
        const start=lane < -16?370:580
        const length=lane < -16?210:320
        const t=T.MathUtils.clamp((x-start)/length,0,1)
        return -6*t*(1-t)*(lane < -16?6:10)/length
      }
      if(four) {
        const merge=ghat?T.MathUtils.smoothstep(x,580,900):0
        lanes.push(-16+10*merge)
        if(!ghat||x<580) lanes.push(-22+6*(ghat?T.MathUtils.smoothstep(x,370,580):0))
      }
      const left=lanes.at(-1)!
      for(const lane of lanes) {
        const yaw=slope(lane)
        put(0x817970,x,lane,-.42,4.5,.54,5.06,0,false,0,yaw)
        const ties=lane===0?8:4
        for(let j=0;j<ties;j++) put(0xb5aa97,x+j*5/ties-2.2,lane,-.12,2.8,.16,.25)
        for(const side of [-1,1]) {
          const rail=lane+side*(s.standard?.755:.875)
          put(rust,x,rail,0,.1,.15,5.06,0,false,0,yaw)
          put(steel,x,rail,.09,.075,.05,5.06,0,false,0,yaw)
        }
        if(s.electrified) {
          put(black,x,lane,5.65,.035,.035,5.1)
          put(steel,x,lane,6.26,.03,.03,5.1)
          if(x%40===0) put(black,x,lane,6,.06,.65,.06)
        }
      }
      if(four && x>=160 && x<280) {
        for(const side of [-1,1]) put(steel,x,-(x-160)/20+side*.875,.09,.09,.06,5.1,0,false,0,.05)
      }
      const edge=replayTracks?left:-6
      if(elevated||s.bridge) {
        put(0xb1aaa1,x,edge/2,-1.1,6-edge,1,5.1)
        if(x%30===0) put(0xb1aaa1,x,edge/2,-8,4,14,3)
      }
      for(const side of [-1,1]) {
        if(s.bridge) {
          put(steel,x,(side>0?2.4:edge-2.4),-1,.32,2,5.1)
          put(steel,x,(side>0?2.4:edge-2.4),1.4,.13,.16,5.1)
          put(steel,x,(side>0?2.4:edge-2.4),.7,.14,1.5,.14)
          put(rust,x,(side>0?2.41:edge-2.41),-1,.14,.18,5.3,x%10?.34:-.34)
        }
        if(s.tunnel&&!replayTracks) {
          put(0x484748,x,-3+side*6.45,3,1,8,5.15)
          put(0x484748,x,-3,7,14,1,5.15)
          if(!at(x-5).s.tunnel || !at(x+5).s.tunnel) {
            put(0xab9983,x,-3+side*8,4,4,10,2)
            put(0xab9983,x,-3,8,21,2,2)
          }
        }
      }
      if(x>=0&&x<train.length) {
        if(x%block===0 && x>0) {
          put(steel,x,-3,2,.14,5,.14)
          put(black,x,-3,4,.65,2.45,.35)
          const lights=[0xff2920,0xffbe00,0x16ff67,0xffbe00].map((color,i)=>{
            const light=new T.Mesh(new T.SphereGeometry(.21,8,6),new T.MeshBasicMaterial({color,toneMapped:false}))
            const {p,q}=at(x)
            light.position.set(-3,3.18+i*.55,.2).applyQuaternion(q).add(p)
            group.add(light)
            return light
          })
          signals.push({x,lights})
        }
        if(x%1000===0) board(x,String(x/1000)+' km',.8)
        if(x%1000===40||at(x-5).s!==s) board(x,String(s.limit))
        if(x%1000===90||at(x-45).s!==at(x-40).s) board(x,s.grade?(s.grade>0?'+':'-')+'1/'+Math.round(1/Math.abs(s.grade)):'LEVEL')
        if(x===65||x===train.length-350) board(x,'W/L')
        if(at(x+300).s.limit<s.limit&&at(x+295).s===s) board(x,'CAUTION')
      }
      if(s.electrified&&x%40===0&&!s.tunnel) {
        for(const lane of [left-2.6,2.6]) put(steel,x,lane,3,.18,7,.22)
        put(steel,x,left/2,6.4,5.4-left,.22,.22)
      }
      if(s.bridge) {
        put(0x388292,x,0,-15,500,.5,6)

      } else if(!elevated) {
        put(sand?0xe8ad5d:0x79883e,x,left/2,-1.1,16-left,1,5.24)
        for(const side of [-1,1]) {
          if(coast&&side===1) put(0x368797,x,109,-1.5,204,1,8.5)
          const n = Math.abs(Math.sin(x*71.3+side*5.2)*9375)%1
          const edge=side<0?left:0
          if(x%20===0) {
            if(!ghat&&!sand&&!coast) put(x%60?0xbcb746:0x5b8736,x,side*46,-1,70,.3,19)
          }
          if(ghat && x<train.length-300)
            put(0x484748,x,edge+side*(s.tunnel?10:18+n*7),2,7,6+n*14,8,n*.32,true)
          if(!sand&&!s.tunnel&&!(coast&&side===1)&&x<train.length-300) {
            for(let i=0;i<3;i++) put(grass,x+i*1.67,edge+side*(3+n*1.6),-.61,1+n,1+n,1)
            const {p,q}=at(x)
            temp.position.set(edge+side*(6+n*3),-.82,0).applyQuaternion(q).add(p)
            temp.quaternion.copy(q)
            temp.rotateY(n*6)
            temp.scale.setScalar(.65+n)
            temp.updateMatrix()
            bushes.push(temp.matrix.clone())
          }
          if(!sand && !s.tunnel && n>.28 && !(coast&&side===1)) {
            const a = edge+side*(side>0?32+12*n:11+18*n), height=3+n*7
            const {p,q}=at(x)
            temp.position.set(a,-.95,0).applyQuaternion(q).add(p)
            temp.quaternion.copy(q)
            temp.rotateY(n*6)
            temp.scale.setScalar(height)
            temp.updateMatrix()
            trees.push(temp.matrix.clone())
            put(0x674632,x,a,height/2-1,.28,height,.28)
            for(const direction of [-1,1]) put(0x674632,x+direction*.8,a,height-2,.16,2.8,.16,direction*.72)
            for(let j=0;j<13;j++) {
              const angle=j*2.4+x
              put([0x35622a,0x568935,0x284b28][j%3],x+Math.cos(angle)*3*n,
                a+Math.sin(angle)*3*n,height-1+Math.sin(j*7)*n*1.7,.68+n,coast?.34:.72+n,.82+1.3*n,angle,true)
            }
          }
        }
      }
      if(x>=train.length-300 && x<=train.length+40) {
        if(x<train.length-20&&x>=train.length-240) {
          put(0x506b7c,x,5.6,5.24,6.05,.16,5.1)
          put(white,x,2.62,5.12,.09,.26,5.1)
          if(x%10===0) {
            put(steel,x,6,3,.18,4.28,.18)
            put(steel,x,5.42,5,5.65,.19,.15)
            put(steel,x,5.12,4.54,2.08,.1,.1,0,false,-.47)
          }
        }
        for(const lane of replayTracks?[left-5]:four?[-11,-27]:[-11]) {
          put(0xc7bba5,x,lane,0,5.4,1.9,5.1)
          for(const side of [-1,1]) put(0xffcd34,x,lane+side*2.5,.97,.16,.03,5.1)
          if(x===train.length+15) board(x,place,3,lane)
        }
        put(0xc7bba5,x,5.4,0,6,1.9,5.1)
        put(0xffcd34,x,2.6,.97,.16,.03,5.1)
      }
    }
    if(base===0&&!elevated) {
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
      const mesh = new T.InstancedMesh(key===grass?blades:key<0?rock:cube,paint(Math.abs(key)),list.length)
      list.forEach((m,i)=>mesh.setMatrixAt(i,m))
      if([0x674632,-0x35622a,-0x568935,-0x284b28].includes(key)) fallback.push(mesh)
      mesh.castShadow = key!==grass
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }

  const services=traffic(place,0).map(({kind})=>{
    const engine=kind==='local'?'VB8':kind==='goods'?'WAG9':elevated?'E5':sand?'WDP4D':'WAP7'
    const coaches=engine==='VB8'||elevated?[]:Array(9).fill(kind==='goods'?'coal':'chair')
    const other=new Train({engine,coaches,middle:6,route:train.route})
    return {model:fleet(scene,other,dust),size:other.cars.length}
  })
  const count = train.cars.length
  const stock=fleet(scene,train,dust)
  const lamp=new T.SpotLight(0xfff5cf,2400,130,.32,.55)
  const head=new T.Group()
  head.add(lamp,lamp.target)
  lamp.position.set(0,2.4,-.1)
  lamp.target.position.set(0,0,-38)
  const halo=new Uint8Array(64*64*4)
  for(let i=0;i<4096;i++) {
    const d=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32
    halo.set([255,242,190,255*Math.max(0,1-d)**4],i*4)
  }
  const texture=new T.DataTexture(halo,64,64)
  texture.needsUpdate=true
  const bloom=new T.SpriteMaterial({map:texture,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
  for(const side of [-1,1]) {
    const light=new T.Sprite(bloom)
    light.position.set(side*.92,2.23,train.engine.cars?.53:.27)
    light.scale.setScalar(2.9)
    head.add(light)
  }
  scene.add(head)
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
  let selected=-1, cutTime=0, post=0
  function showChunks(focus:number,quality:number) {
    for(const chunk of chunks) chunk.group.visible=Math.abs(chunk.x-focus)<850-quality*135
  }
  let paired=0, detached=0, tail=0
  function update(a:Frame,b:Frame,t:number,u:Input,time:number,lean:number,quality=0) {
    const positions=b.x.map((v,i)=>T.MathUtils.lerp(a.x[i]??v,v,t))
    const x=positions[0]
    if(positions.length>count) {
      paired ||= time
      tail=positions[count]
    } else if(paired) detached ||= time
    const joining=paired && !detached && time-paired<3
    const focus=joining|| (detached && time-detached<3) ? tail : x
    if(selected!==u.camera) {
      selected=u.camera
      cutTime=time
      post=x+45
    }
    const elapsed=time-cutTime
    const shot=selected===2?3+Math.floor(elapsed/9)%5:selected
    const phase=elapsed%9/9
    const length=x-positions.at(-1)!+23.54
    const center=x-length/2
    let target=focus, eye=focus-24, side=8, height=8
    const cab=!!at(x).s.tunnel||shot===0
    if(cab) {
      eye=x+1
      target=x+55
      side=0
      height=3.5
    } else if(focus!==x) {
      eye=focus-14
      side=11
    } else if(shot===3||shot===4) {
      target=x-length*(shot===3?1-phase:phase)
      eye=target+(shot===3?-9:9)
      side=13
      height=10
    } else if(shot===5) {
      const angle=phase*Math.PI*2
      const radius=Math.max(62,length*.78)
      eye=center+radius*Math.sin(angle)
      side=radius*Math.cos(angle)
      height=radius*.46
      target=center
    } else if(shot===6) {
      if(x-post>length+12||post-x>100) post=x+45
      eye=post
      target=T.MathUtils.clamp(post,x-length,x)
      side=7
      height=2.7
    } else if(shot===7) {
      eye=center-65
      target=center
      side=62
      height=Math.max(85,length*.65)
    }
    showChunks((eye+target)/2,quality)
    const anchor=at(eye)
    camera.position.set(side+lean*(cab?.65:2),height,0).applyQuaternion(anchor.q).add(anchor.p)
    camera.lookAt(at(target).p.add(new T.Vector3(0,cab?2.6:2,0)))
    const shake=Math.min(1,b.speed/300)
    camera.rotateZ(.002*shake*Math.sin(time*23))
    camera.position.y+=.024*shake*Math.sin(time*39)
    const seconds=T.MathUtils.lerp(a.seconds,b.seconds,t)
    const rear=place==='Plains'?occupied(seconds):Infinity
    for(const signal of signals) {
      const state=aspect(signal.x,rear)
      signal.lights.forEach((light,i)=>light.visible=[state==='red',state.includes('yellow'),state==='green',state==='double yellow'][i])
    }
    traffic(place,seconds).forEach(({lane,rear,direction},index)=>{
      const {model,size}=services[index]
      model.reset()
      for(let i=0;i<size;i++) {
        const mid=rear+direction*(size-i-.5)*23.54
        if(Math.abs(mid-focus)>560) continue
        const {p,q}=at(mid)
        p.add(new T.Vector3(lane,0,0).applyQuaternion(q))
        if(direction<0) q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI))
        model.car(i,p,q,detail(p.distanceTo(camera.position),quality))
      }
    })
    stock.reset()
    for(let i=0;i<count+2;i++) {
      if(i>=count&&(!paired||(detached&&time-detached>=7))) continue
      const front=i<count?positions[i]:tail-(i-count)*23.54-
        (detached?(time-detached)**2:Math.max(0,3-(time-paired))**2)
      const mid=front-11.77
      const {p,q,s}=at(mid)
      const distance=p.distanceTo(camera.position)
      if(distance>570) continue
      if(s.radius) q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.sin(time*3+i)*.016*b.speed/45))
      stock.car(i,p,q,detail(distance,quality),offset=>at(mid+offset),b.forces[i])
      if(!i) {
        head.position.set(0,0,-11.77).applyQuaternion(q).add(p)
        head.quaternion.copy(q)
      }
    }
    head.visible=u.light
    head.children.forEach(child=>{if(child instanceof T.Sprite) child.visible=!cab})
    sparks.visible=b.slip
    sparks.position.copy(at(x-3.77).p)
    sparks.quaternion.copy(head.quaternion)
    sparks.children.forEach((m,i)=>m.position.set((i%2?1:-1)*(1+Math.random()),.2+Math.random()*.65,Math.random()*4))
    rain.visible=coast
    rain.position.copy(camera.position)
    rain.position.y-=time*16%6
  }
  return {scene,camera,update,showChunks,at,plants,stock,paints:materials,materials:[...materials.values(),...stock.materials],coast}
}
