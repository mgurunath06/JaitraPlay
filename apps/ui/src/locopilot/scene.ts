import * as T from 'three'
import { fleet, detail } from './stock'
import { regional, scripts } from './states'
import { valley } from './valley'
import kasara from './kasara.json'
import { aspect, block, occupied, trafficRear, traffic } from './corridor'
import { Train } from './physics'
import type { Frame, Input } from './run'
import { atmosphere } from './atmosphere'
import { effects, feel } from './feel'
import { wildlife } from './life'
import { clipGuard } from './cameras'
import { crossings, hornTargets, whistleBoard } from './trackside'
import { noon, type Plan } from './weather'

// Integrate constant curvature exactly. Alternate bends to keep the ghat on the hillside.
export function alignment(train: Train) {
  const angles=new T.Euler()
  function pose() { return {p:new T.Vector3(),q:new T.Quaternion(),s:train.route[0]} }
  function segment(x:number) {
    let i=0
    while(i<train.ends.length-1&&x>=train.ends[i]) i++
    return i
  }
  if(train.route.at(-1)?.station==='Igatpuri' && Math.abs(train.length-kasara.points.at(-1)![0])<1) {
    const points=kasara.points
    const curve=new T.CatmullRomCurve3(points.map(([,east,north])=>new T.Vector3(east,0,-north)))
    const last=points.length-1
    const dir=new T.Vector3(),back=new T.Vector3()
    function point(x:number,out:T.Vector3) {
      let lo=0, hi=last
      while(hi-lo>1) {
        const mid=(hi+lo)>>1
        if(points[mid][0]<x) lo=mid
        else hi=mid
      }
      const f=(x-points[lo][0])/(points[hi][0]-points[lo][0])
      if(f<0||f>1) return out.copy(curve.points[lo]).lerp(curve.points[hi],f)
      return curve.getPoint((lo+f)/last,out)
    }
    return (x:number,out=pose())=>{
      out.s=train.route[segment(x)]
      point(x,out.p).y=T.MathUtils.clamp(x-1000,0,10000)/37
      point(x+1,dir).sub(point(x-1,back))
      out.q.setFromEuler(angles.set(Math.atan(out.s.grade),Math.atan2(-dir.x,-dir.z),0,'YXZ'))
      return out
    }
  }
  const start = new T.Vector3()
  let angle = 0, offset = 0
  const spans = train.route.map((s,i) => {
    const origin = start.clone(), yaw = angle, base = offset
    const curvature = s.radius ? (i % 2 ? 1 : -1) / s.radius : 0
    function sample(x: number,out=pose()) {
      const d = x - base, a = yaw + d * curvature
      const chord = curvature ? 2 * Math.sin(d * curvature / 2) / curvature : d
      out.p.set(-Math.sin((yaw+a)/2)*chord, d*s.grade, -Math.cos((yaw+a)/2)*chord).add(origin)
      const cant = Math.sign(curvature) * .074 * Math.max(0,Math.min(1,d/30,(s.length-d)/30))
      out.q.setFromEuler(angles.set(Math.atan(s.grade),a,cant,'YXZ'))
      out.s=s
      return out
    }
    offset += s.length
    start.copy(sample(offset).p)
    angle += curvature * s.length
    return sample
  })
  return (x:number,out=pose())=>spans[segment(x)](x,out)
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

export function buildScene(train: Train, replayTracks=0, streaming=false,plan:Plan=noon) {
  const scene = new T.Scene(), at = alignment(train)
  const ghat = train.route.some(s=>s.summit), coast = train.route.some(s=>s.wet||s.guideway)
  const westernGhats=train.route.at(-1)?.station==='Subrahmanya'
  const barak=westernGhats||train.route.at(-1)?.station==='Silchar'
  const assam=train.route.at(-1)?.station==='New Jalpaiguri'
  const desert=train.route.at(-1)?.station==='Jaisalmer'
  const sand=desert||(!barak&&!train.route[0].electrified&&!train.route[0].guideway)
  const place=train.route.at(-1)?.station ?? ''
  const kashmir=place==='Srinagar'
  const startOf=(region:string)=>train.ends[train.route.findIndex(s=>s.region===region)-1]
  const anji=kashmir?startOf('Anji Khad'):0
  const chenab=kashmir?startOf('Chenab'):0
  const pir=kashmir?startOf('Pir Panjal'):0
  const snowLine=kashmir?train.ends[train.route.findIndex(s=>s.region==='Pir Panjal')]:Infinity
  const tea=place==='Coonoor', coffee=place==='Araku'
  const mountain=tea||coffee||barak
  const stateLine=!!scripts[place]&&!coffee
  const showValley=valley(scene,desert?'Desert':place)
  const shimmer={value:0}
  const origin=train.route[0].guideway
  const elevated=!!origin||!!train.route[0].standard
  const signals:{x:number,lights:T.Mesh[]}[]=[]
  const roads=crossings(train)
  const boards=new Set(hornTargets(train).map(whistleBoard))
  const details:T.Object3D[]=[]
  const unlit:T.MeshBasicMaterial[]=[]
  const haze = coast ? 0xadc1ca : sand ? 0xffe0ad : 0xc4e1ee
  scene.fog = new T.FogExp2(haze,barak?.0025:tea?.00165:ghat?.00085:coast?.0011:.00095)
  scene.background = new T.Color(haze)
  const ambient=new T.HemisphereLight(0xdcefff,0x978467,1.45)
  scene.add(ambient)
  const air=atmosphere(scene,haze,scene.fog.density,ambient)
  const life=wildlife(scene,train,at)
  const steel = 0x52616a, black = 0x20252a, rust = 0x91492c, white = 0xeee8d6
  const dust = grain(45), gravel = grain(185), landscape = grain(81)
  landscape.repeat.set(22,3)
  const foliage = grain(151)
  foliage.repeat.set(3,2)
  const cube = new T.BoxGeometry(), rock = new T.IcosahedronGeometry(1,1)
  const materials = new Map<number,T.MeshStandardMaterial>()
  let setupPaint:((material:T.MeshStandardMaterial)=>void)|undefined
  function paint(color: number) {
    let m = materials.get(color)
    if (!m) {
      const metal = [steel,black,rust,white,0xc72b24,0x205ba6,0x163444].includes(color)
      const map = color===rust ? gravel : metal ? dust : [0x817970,0xb5aa97,0x484748].includes(color) ? gravel :
        [0x35622a,0x568935,0x284b28].includes(color) ? foliage : landscape
      const water = color===0x388292 || color===0x368797
      m = new T.MeshStandardMaterial({color,map,bumpMap:map,bumpScale:metal?.012:.22,
        metalness:metal?.42:water?.24:.04,roughness:water?.17:coast&&color===steel?.12:color===0x163444?.09:metal?(coast?.21:.38):.86})
      if(desert&&map===landscape) m.onBeforeCompile=shader=>{
        shader.uniforms.heatTime=shimmer
        shader.vertexShader='uniform float heatTime;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          gl_Position.y+=.0015*gl_Position.w*smoothstep(55.,180.,-mvPosition.z)
            *sin(mvPosition.x*1.3+mvPosition.y*3.+heatTime);
        `)
      }
      materials.set(color,m)
      setupPaint?.(m)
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
  const grass=0x758336, fence=0xd5cfbf, lampGlass=0xfff3cf, concrete=0xc7bba5
  paint(grass).side=T.DoubleSide
  const chunks = new Map<number,T.Group>()
  const platform=Math.round(train.length/5)*5
  const temp = new T.Object3D()
  const placement=at(0)
  // Scratch transforms are copied into each chunk's own instance buffer.
  const batches=new Map<number,{data:Float32Array,count:number}>()
  function buildChunk(base:number) {
    const group = new T.Group()
    const trees:T.Matrix4[]=[],bushes:T.Matrix4[]=[],fallback:T.InstancedMesh[]=[]
    plants.push({group,trees,bushes,fallback})
    chunks.set(base,group)
    scene.add(group)
    // Sample a continuous height field in track coordinates at shared chunk edges.
    if(!origin) for(const side of [-1,1]) {
      const terrain=new T.PlaneGeometry(1,1,2,40)
      const pos=terrain.attributes.position
      for(let row=0;row<=40;row++) {
        const {p,q,s}=at(base+row*5-2.5)
        const yaw=new T.Euler().setFromQuaternion(q,'YXZ').y
        for(const [col,d] of [5,40,95].entries()) {
          const h=barak&&s.bridge?-64:(assam||stateLine)&&s.bridge?-16:kashmir&&s.bridge?(s.region==='Chenab'?-362:-190):
            base>=snowLine&&side>0&&col>0?-8:(mountain||s.goods)&&s.bridge?-16:(elevated?-10:coast&&side>0?-16:-.82)-(col===2?12:0)
          pos.setXYZ(row*3+col,p.x+Math.cos(yaw)*side*d,p.y+h,p.z-Math.sin(yaw)*side*d)
        }
      }
      if(side>0) {
        const index=terrain.index!.array
        for(let i=0;i<index.length;i+=3) {
          const first=index[i]
          index[i]=index[i+1]
          index[i+1]=first
        }
      }
      terrain.computeVertexNormals()
      const ground=paint(base>=snowLine?0xe3edf3:sand?0xe8b06a:ghat?0x586a36:0x879a40)
      ground.side=T.DoubleSide
      const hill=new T.Mesh(terrain,ground)
      hill.receiveShadow=true
      group.add(hill)
    }
    function put(color:number,x:number,lateral:number,y:number,w:number,h:number,l:number,tilt=0,round=false,roll=0,yaw=0) {
      const {p,q} = at(x,placement)
      temp.position.set(lateral,y,0).applyQuaternion(q).add(p)
      temp.quaternion.copy(q)
      temp.rotateX(tilt)
      temp.rotateZ(roll)
      if(yaw) temp.rotateY(yaw)
      temp.scale.set(w,h,l)
      temp.updateMatrix()
      const key = round ? -color : color
      let batch=batches.get(key)
      if(!batch) {
        batch={data:new Float32Array(16*16),count:0}
        batches.set(key,batch)
      }
      if(batch.count*16===batch.data.length) {
        const larger=new Float32Array(batch.data.length*2)
        larger.set(batch.data)
        batch.data=larger
      }
      temp.matrix.toArray(batch.data,batch.count++*16)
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
      if(scripts[label]) {
        ctx.font='bold 46px sans-serif'
        ctx.fillText(label,128,50,245)
        ctx.fillText(scripts[label],128,106,245)
      } else ctx.fillText(label,128,95,245)
      const sign=new T.Mesh(new T.PlaneGeometry(1.55,.8),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas)}))
      const {p,q}=at(x)
      sign.position.set(lane,y,.06).applyQuaternion(q).add(p)
      sign.quaternion.copy(q)
      group.add(sign)
    }
    if(origin) {
      const mid=base+97.5, crossing=at(mid).s.bridge
      const town=mid<1500?origin:mid>platform-1500?place:''
      const cape=town==='Kanyakumari'
      const left=-6*Math.max(1,replayTracks-1)
      const stone=0xc2ccd0, orange=0xff922e, teal=0x368797
      const {region,grade}=at(mid).s
      const inland=region && region!=='Mumbai coast'
      if(inland) {
        put(grade?0x818048:0x93aa53,mid,0,-10,1800,2,204)
        for(const side of [-1,1]) {
          const n=Math.sin(base*.013+side)
          if(grade) {
            const h=70+35*n
            for(let j=0;j<5;j++)
              put(region==='Eastern Ghats'?0x537441:0x95734c,mid,side*220,-10+h*(j+.5)/5,300-j*55,h/5,310-j*50,0,true)
          } else if(region==='Delhi skyline'||town==='Bangalore') {
            for(let j=0;j<4;j++) {
              const h=42+27*Math.sin(j+base+side)
              put(stone,base+j*50,side*(110+35*n),-9+h/2,30,h,35)
              put(steel,base+j*50,side*(110+35*n),h-9,31,2,36)
            }
          } else put(n>0?0xdcbc66:0x61893b,mid,side*102,-9,160,.3,195)
        }
      } else put(teal,mid,0,-12,1800,1,200)
      if(!crossing&&!inland) {
        put(0xe9cd88,mid,-285,-11,600,2,200)
        put(0x789852,mid,-293,-10,600,2,200)
      }
      // Continuous U-beams on every comparison lane.
      for(let lane=0;lane>=left;lane-=6) {
        put(stone,mid,lane,-.55,4.6,1,200)
        for(const side of [-1,1]) {
          put(stone,mid,lane+side*2,.52,.35,1.16,200)
          put(steel,mid,lane+side*1.81,.68,.04,.32,200)
        }
        for(let x=base;x<base+200;x+=25) {
          put(stone,x,lane,-6,1.8,11,2)
          put(stone,x,lane,-1.5,4,.95,2)
          put(orange,x,lane-2,1.32,.19,.52,.28)
        }
      }
      if(base===0||base===platform-200||base===platform) {
        put(stone,mid,6,0,7.4,2,200)
        put(orange,mid,2.6,1.03,.25,.06,200)
        put(steel,mid,6,5.9,7,.22,200)
        for(let x=base;x<base+200;x+=20) put(steel,x,8,3.4,.25,5,.25)
        board(base+15,base===0?origin:place,3,3.55)
      }
      if(crossing) {
        // Twin cable fans frame the open-water span without obstructing the train.
        for(const lane of [left-3.5,3.5]) {
          put(stone,mid,lane,9,1.6,44,2.2)
          put(orange,mid,lane,31,1.7,2,2.3)
          for(const d of [-85,-60,-35,35,60,85])
            put(stone,mid+d/2,lane,13,.14,.14,Math.hypot(32,d),-Math.atan(32/d))
        }
        put(stone,mid,left/2,26,9-left,1.6,2)
      }
      if(region && (base===0||train.ends.includes(base))) board(base+100,region,3,3.3)
      // Gateway of India and India Gate, seen side-on from the elevated line.
      if((origin==='Mumbai'&&base===600)||(place==='Delhi'&&base===platform-800)) {
        const gateway=origin==='Mumbai'&&base===600
        for(const side of [-1,1]) {
          put(0xd7ab75,mid+side*10,42,3,11,24,10)
          if(gateway) put(0xb9814b,mid+side*12,42,19,7,10,7,0,true)
        }
        put(0xd7ab75,mid,42,16,13,7,32)
        put(0xb9814b,mid,42,21,14,3,gateway?34:22)
      }
      if(!region&&base===train.ends[0]) board(base+20,'PAMBAN',3,3.3)
      for(let x=base;x<base+200;x+=50) {
        const n=Math.sin(x*37)
        if(!crossing) {
          const palm=left-10+n*4
          put(0x895f39,x,palm,-3,.46,12,.46)
          for(let j=0;j<7;j++) {
            const a=j*Math.PI*2/7
            put(0x32814a,x+1.7*Math.cos(a),palm+1.7*Math.sin(a),2.7,.86,.27,4,.36,true,0,a)
          }
          if(town) {
            const h=town==='Chennai'?30+n*21:10+n*5
            put(stone,x,left-44,-9+h/2,21,h,29)
            for(let y=3;y<h;y+=4) put(steel,x,left-33.4,y-9,.3,1.6,26)
          }
        }
        if(!inland&&(x===base||crossing)) {
          const boat=(crossing&&x%100===0?-1:1)*(60+28*n)
          put(orange,x,boat,-11,3,2,11,0,true)
          put(stone,x,boat,-9.7,2,1.6,4)
          put(steel,x+2,boat,-7,.14,8,.14)
          put(orange,x+1,boat,-4,.12,1,2)
        }
      }
      function temple(lane:number,y:number) {
        for(let j=0;j<9;j++) {
          put(j%2?orange:0xffe4a3,mid,lane,y+j*2,16-j*1.35,2,21-j*1.6)
          put(0xad5237,mid,lane,y+j*2+1,17-j*1.35,.35,22-j*1.6)
        }
      }
      if(town==='Rameswaram'&&base%600===0) temple(left-24,-8)
      if(cape&&(base===0||base===platform-200)) {
        put(0x62544c,mid,67,-10,36,8,39,0,true)
        temple(67,-3)
        board(base+45,'Vivekananda Rock',3,3.5)
        board(base+95,'Three Seas',3,3.5)
      }
    } else for(let x=base;x<base+200;x+=5) {
      const {s}=at(x)
      const lift=s.goods?1.8:0
      const clearance=westernGhats?lift:0
      const harbour=s.region==='Port'||s.region==='Bay of Bengal'
      if(stateLine&&x>=0&&x<train.length) {
        regional(put,place,x,s)
        if(x===0&&s.region) board(34,s.region,2.8,4)
      }
      if(s.goods && !stateLine && !barak && s.region && x>=0 && x<train.length) {
        const region=s.region
        if(x===0||train.ends.includes(x)) board(x+55,region,3,3.4)
        if(region.includes('JNPT')||region.endsWith('yard')||region.includes('Dankuni')) {
          for(const lane of [15,22,29]) {
            for(const side of [-1,1]) put(steel,x,lane+side*.84,0,.1,.16,5.1)
            if(x%15===0 && (x+lane)%4) for(let j=0;j<(region.includes('JNPT')?3:1);j++)
              put([0xb84a32,0x216594,0xdca333,0x188075][(x+lane+j)%4],x,lane,1.3+j*2.6,2.6,2.56,12)
          }
          if(region.includes('JNPT')&&x%100===25) {
            for(const lane of [11,34]) put(0xdf5529,x,lane,10,1.2,21,2)
            put(0xdf5529,x,32,20,48,1.6,2.4)
            put(0xdf5529,x,15,25,1,10,1)
            put(steel,x,34,25,.23,.23,40,0,false,1.32)
            put(black,x,44,13,.14,13,.14)
            put(0xffb832,x,44,6.5,4,.6,1)
          }
        } else if(region==='Dhanbad coal belt' && x%50===0) {
          for(let j=0;j<5;j++) put(0x303238,x,24,j*1.4,26-5*j,1.6,39-7*j)
          if(x%200===0) {
            put(0x894330,x,46,14,4,30,4)
            put(0xeae2ce,x,46,25,4.1,2,4.1)
          }
        } else if((region==='Salt pans'||region==='Bengal paddy')&&x%30===0) {
          const salt=region==='Salt pans'
          for(const lane of [24,52]) {
            put(salt?0xf3eddc:0x8bbd39,x,lane,-.52,27,.26,29)
            put(salt?0xaacecf:0x749f72,x,lane,-.35,24,.12,salt?25:3)
          }
        } else if(region==='Kanpur'||region==='Prayagraj') {
          const height=region==='Kanpur'?5:8
          for(const lane of [3.8,-10]) {
            put(steel,x,lane,height,.32,.4,5.1)
            put(rust,x,lane,height/2,.24,.26,Math.hypot(height,5),(x%10?1:-1)*Math.atan(height/5))
          }
        }
      }
      if((assam||barak)&&x>=0&&x<train.length) {
        if(!westernGhats&&s.region&&(x===0||train.ends.includes(x))) board(x+35,s.region)
        if(assam&&x%100===0)
          put(0x638778,x,-235,10,175,95+40*Math.sin(x*.012),210,0,true)
        if(s.region==='Saraighat · Brahmaputra') {
          // Through truss with a road deck above the railway.
          put(0x525e60,x,-3,9,13,.55,5.1)
          for(const lane of [-9,3]) {
            put(steel,x,lane,4,.42,.48,Math.hypot(10,5),x%10?1.107:-1.107)
            if(x%10===0) put(steel,x,lane,4,.42,10,.42)
          }
        }
        if(s.region==='Assam paddy'&&x%30===0)
          for(const lane of [24,52]) {
            put(0xa8ca48,x,lane,-.55,27,.3,29)
            put(0x86b2ac,x,lane,-.39,25,.1,3)
          }
        if(s.region==='Bamboo villages'&&x%120===0) {
          put(0xc69858,x,24,2,7,4,10)
          for(const side of [-1,1]) put(0x815633,x,24+side*2,5,5,.4,12,0,false,-side*.5)
          for(let j=0;j<7;j++) {
            put(0x728831,x+10+j,18,4,.22,10,.22,0,false,(j-3)*.08)
            put(0x45752e,x+10+j,18,9,3,4,2,0,true)
          }
        }
        if(barak&&x%40===0)
          for(const side of [-1,1]) put(0x285f3a,x,side*105,0,115,145+65*Math.sin(x*.017),125,0,true)
      }
      if(kashmir) {
        if(x===1420) board(x,'Vaishno Devi')
        if(x===35) board(x,'Jammu Tawi')
        if(x===anji-50) board(x,'Anji Khad')
        if(x===chenab-50) board(x,'Chenab · 359 m')
        if(x===pir-50) board(x,'Pir Panjal')
        if(s.region==='Pir Panjal'&&(x-pir)%40===0) {
          put(lampGlass,x,2.74,4,.18,.32,2)
          if((x-pir)%400===0) board(x,Math.ceil((snowLine-x)/200)+' km',3,2.5)
        }
        if(s.bridge) {
          const arch=s.region==='Chenab'
          put(0x388292,x,0,arch?-359:-188,560,1,5.2)
          for(const lane of [-9,3]) {
            if(arch) {
              // Twin parabolic ribs, with vertical spandrels up to the deck.
              const d=x-chenab-400, depth=9+.00135*d*d
              const slope=-.0027*d
              put(rust,x,lane,-depth,2,3,5.3*Math.hypot(1,slope),Math.atan(slope))
              if(x%20===0) {
                put(steel,x,lane,-depth/2,1,depth,1)
                put(rust,x,-3,-depth,14,1,1)
              }
            } else {
              const d=x-anji-200
              if(!d) {
                put(0xd6d3c9,x,lane,-32,4,312,6)
                put(0xd6d3c9,x,-3,118,16,5,5)
              } else if(d%20===0) {
                const h=90+Math.abs(d)*.1
                put(white,x-d/2,lane,h/2,.36,.36,Math.hypot(d,h),-Math.atan(h/d))
              }
            }
          }
          if(arch&&x%60===0) for(const side of [-1,1])
            put(0xe2eaf1,x,side*(95+45*Math.sin(x)),-125+20*Math.sin(x/40),54,9,47,0,true)
        } else {
          const snowy=x>=snowLine
          if(x%80===0) for(const side of [-1,1]) {
            const h=(snowy?170:55)*(1+.32*Math.sin(x*side/105+side))
            const lane=side*(snowy?340:165)
            put(snowy?0x647884:0x486543,x,lane,-18,120,h,115,0,true)
            if(snowy) put(0xf3faff,x,lane,h*.67-18,73,h*.4,70,0,true)
          }
          if(snowy) {
            put(0x368797,x,131,-1.6,230,.5,5.6)
            if(x%25===0&&x<platform-250) {
              const lane=-19+4*Math.sin(x)
              put(0x674532,x,lane,4,.84,10,.84)
              for(const j of [-1,0,1])
                put(j?0xb74720:0xe49029,x+j*3,lane,11-2*Math.abs(j),4,5,4,0,true)
            }
          }
        }
      }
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
      const gauge=s.standard?1.435:1.676
      const railHead=.075
      for(const lane of lanes) {
        const yaw=slope(lane)
        put(0x817970,x,lane,-.35,3.5,.38,5.06,0,false,0,yaw)
        const ties=8
        for(let j=0;j<ties;j++) put(0xb5aa97,x+j*5/ties-2.1875,lane-yaw*(j*5/ties-2.1875),-.12,s.standard?2.6:2.75,.16,.23,0,false,0,yaw)
        for(const side of [-1,1]) {
          const rail=lane+side*(gauge+railHead)/2
          put(rust,x,rail,0,.1,.15,5.06,0,false,0,yaw)
          put(steel,x,rail,.09,railHead,.05,5.06,0,false,0,yaw)
        }
        if(s.electrified) {
          put(black,x,lane,5.65+lift,.035,.035,5.1)
          put(steel,x,lane,6.26+lift,.03,.03,5.1)
          if(x%60===0) put(black,x,lane,6+lift,.06,.65,.06)
        }
      }
      if(four && x>=160 && x<280) {
        for(const side of [-1,1]) put(steel,x,-(x-160)/20+side*.875,.09,.09,.06,5.1,0,false,0,.05)
      }
      const edge=replayTracks?left:-6
      if(elevated||s.bridge) {
        put(0xb1aaa1,x,edge/2,-1.1,6-edge,1,5.1)
        if(barak&&x%40===0) put(0xb1aaa1,x,edge/2,-32,5,64,4)
        else if(!barak&&!kashmir&&x%30===0) put(0xb1aaa1,x,edge/2,-8,4,14,3)
      }
      for(const side of [-1,1]) {
        if(s.bridge) {
          put(steel,x,(side>0?2.4:edge-2.4),-1,.32,2,5.1)
          put(steel,x,(side>0?2.4:edge-2.4),1.4,.13,.16,5.1)
          put(steel,x,(side>0?2.4:edge-2.4),.7,.14,1.5,.14)
          put(rust,x,(side>0?2.41:edge-2.41),-1,.14,.18,5.3,x%10?.34:-.34)
        }
        if(s.tunnel&&!replayTracks) {
          put(0x484748,x,-3+side*6.45,3+clearance/2,1,8+clearance,5.15)
          put(0x484748,x,-3,7+clearance,14,1,5.15)
          if(!at(x-5).s.tunnel || !at(x+5).s.tunnel) {
            put(0xab9983,x,-3+side*8,4+clearance/2,4,10+clearance,2)
            put(0xab9983,x,-3,8+clearance,21,2,2)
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
        if(x%1000!==0&&x%100===0&&!s.tunnel) {
          put(white,x,2.75,.1,.2,1.1,.16)
          put(black,x,2.75,.45,.21,.2,.17)
        }
        if(x%1000===0) board(x,String(x/1000)+' km',.8)
        if(x%1000===40||at(x-5).s!==s) board(x,String(s.limit))
        if(x%1000===90||at(x-45).s!==at(x-40).s) board(x,s.grade?(s.grade>0?'+':'-')+'1/'+Math.round(1/Math.abs(s.grade)):'LEVEL')
        if(boards.has(x)) board(x,'W/L')
        if(at(x+300).s.limit<s.limit&&at(x+295).s===s) board(x,'CAUTION')
      }
      if(s.electrified&&x%60===0&&!s.tunnel) {
        for(const lane of [left-2.6,2.6]) put(steel,x,lane,3+lift/2,.18,7+lift,.22)
        put(steel,x,left/2,6.4+lift,5.4-left,.22,.22)
      }
      if(s.bridge) {
        if(!kashmir) put(0x388292,x,0,barak?-63:-15,500,.5,6)
        if((coffee||barak)&&x%200===0) {
          if(barak) {
            put(0x39493c,x,-45,-41,20,48,32)
            put(0xb5e3ed,x,-34,-41,2,47,10)
            put(0xe7faff,x,-34,-63,10,4,18,0,true)
          }
          // Split ribbons of water over a stepped basalt face.
          for(let j=0;j<3;j++) {
            put(0x484748,x,-59+j*4,8-j*9,30,46-j*18,34)
            for(const d of [-4,0,3]) put(d?0xa7dbe4:0xe7faff,x+d,-43+j*4,22-j*18,2,18,3)
            put(0xa7dbe4,x,-41+j*4,13-j*18,6,1,12)
          }
        }

      } else if(!elevated) {
        put(x>=snowLine?0xe3edf3:sand?0xe8ad5d:0x79883e,x,left/2,-1.1,16-left,1,5.24)
        for(const side of [-1,1]) {
          if(x>=snowLine) continue
          if(coast&&side===1) put(0x368797,x,109,-1.5,204,1,8.5)
          const n = Math.abs(Math.sin(x*71.3+side*5.2)*9375)%1
          const edge=side<0?left:0
          const road=roads.some(r=>Math.abs(r-x)<=5)
          if(!s.tunnel&&!road&&!((coast||harbour)&&side===1)&&x<train.length-300) {
            put(fence,x,edge+side*4.7,-.3,.11,1.15,.11)
            put(fence,x+2.5,edge+side*4.7,.05,.035,.05,5.1)
          }
          if(x%20===0) {
            if(!ghat&&!sand&&!coast&&!harbour) put(x%60?0xbcb746:0x5b8736,x,side*46,-1,70,.3,19)
          }
          const plantation=tea||s.region==='Tea gardens'
          if((mountain||plantation)&&!s.tunnel&&!road&&x<train.length-300&&side===1&&x%10===0) {
            for(let row=0;row<5;row++) {
              const height=plantation?1.4:2.6+n
              put(plantation?0x76a434:0x345b27,x,15+row*4,height/2-.8,2.7,height,plantation?9.6:6,0,true)
            }
          }
          if(ghat && (!mountain||side<0||s.tunnel) && x<train.length-300)
            put(0x484748,x,edge+side*(s.tunnel?10:18+n*7),2,7,6+n*14,8,n*.32,true)
          if(!sand&&!s.tunnel&&!road&&!((coast||harbour)&&side===1)&&x<train.length-300) {
            for(let i=0;i<3;i++) put(grass,x+i*1.67,edge+side*(3+n*1.6),-.61,1+n,1+n,1)
            const {p,q}=at(x)
            temp.position.set(edge+side*(6+n*3),-.82,0).applyQuaternion(q).add(p)
            temp.quaternion.copy(q)
            temp.rotateY(n*6)
            temp.scale.setScalar(.65+n)
            temp.updateMatrix()
            bushes.push(temp.matrix.clone())
          }
          if(!sand && !s.tunnel && n>.28 && !((coast||harbour)&&side===1)) {
            const a = edge+side*(side>0?32+12*n:11+18*n), height=3+n*7
            const {p,q}=at(x)
            temp.position.set(a,-.95,0).applyQuaternion(q).add(p)
            temp.quaternion.copy(q)
            temp.rotateY(n*6)
            if(coast&&n>.72) {
              // Leaning coconut trunk with a crown of arching, tapered fronds.
              put(0x745638,x,a+.55,height*.5-1,.25,height,.25,0,false,-1.1/height)
              for(let j=0;j<11;j++) {
                const angle=j*2.4+x
                for(let k=0;k<4;k++) {
                  const d=.45+.87*k
                  put(j%2?0x466d22:0x64832c,x-d*Math.cos(angle),a+1.1+d*Math.sin(angle),
                    height-.98+d*(.7-.14*d)-.08*j,.65-.13*k,.095,1.04,
                    .28*d-.7,false,0,angle)
                }
              }
              continue
            }
            // Broad mango-like crowns interspersed with slimmer neem-like trees.
            const spread=n>.62?1.32:.83
            temp.scale.set(height*spread,height,height*spread)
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
            if(x%20===0) put(lampGlass,x,4.2,4.82,.3,.1,1.5)
            put(steel,x,5.12,4.54,2.08,.1,.1,0,false,-.47)
          }
        }
        for(const lane of replayTracks?[left-5]:four?[-11,-27]:[-11]) {
          put(0xc7bba5,x,lane,0,5.4,1.9,5.1)
          for(const side of [-1,1]) put(0xffcd34,x,lane+side*2.5,.97,.16,.03,5.1)
          if(x===platform+15) board(x,place,3,lane)
        }
        put(0xc7bba5,x,5.4,0,6,1.9,5.1)
        put(0xffcd34,x,2.6,.97,.16,.03,5.1)
      }
    }
    if(tea||kashmir||barak||assam||stateLine) train.route.forEach((segment,i)=>{
      const stop=train.ends[i]
      if(!segment.station||stop===platform||stop<base||stop>=base+200) return
      put(0xc7bba5,stop-35,5.4,0,6,1.9,110)
      put(0xf3be44,stop-15,8,2.6,6,3.4,14)
      put(0xc44125,stop-15,8,4.5,8,.5,16)
      board(stop+8,segment.station,2.6,5)
    })
    if(stateLine&&base>=0&&base<platform&&train.ends.some((end,i)=>train.route[i].station&&end===base+200)) {
      const fabric=sand?0xe02f75:place==='Kasaragod'?0xfff3cf:place==='Visakhapatnam'?0x158486:0xd24729
      for(let i=0;i<5;i++) {
        const x=base+155+i*1.6
        put(i%2?fabric:0xf0ac30,x,3.6,1.62,.48,1.38,.5)
        put(0x895237,x,3.6,2.49,.19,.22,.19,0,true)
      }
    }
    for(const road of roads) if(road>=base&&road<base+200) {
      put(0x47464a,road,0,-.07,85,.24,7)
      const far=place==='Plains'||(ghat&&road<900)?-27:-11
      for(const lane of [5,far]) {
        for(let i=0;i<10;i++) put(i%2?black:0xffc025,road-4+i*.8,lane,1,.14,.16,.81)
        put(steel,road+4.4,lane,1.7,.14,3.6,.14)
        put(lampGlass,road+4.4,lane,3.5,.36,.2,.36)
      }
    }
    if(base<=platform && platform<base+200) {
      put(0xf3be44,platform-8,6,2.2,3,2.6,4)
      put(0xc44125,platform-8,6,3.65,4,.35,5)
      put(black,platform-8,4.45,2.6,.1,1.3,3)
      for(const [x,label] of [[platform+16,train.route.at(-1)!.station!],[platform-11,'CHAI']] as const) {
        for(const a of [3.4,7]) put(black,x,a,2,.09,3,.09)
        put(0xffcb24,x,5.2,3.5,4,1.2,.12)
        if(typeof document!=='undefined') {
          const canvas=document.createElement('canvas')
          canvas.width=512; canvas.height=128
          const ctx=canvas.getContext('2d')!
          ctx.fillStyle='#ffcb24'; ctx.fillRect(0,0,512,128)
          ctx.fillStyle='#151513'; ctx.font='bold 74px sans-serif'; ctx.textAlign='center'
          if(scripts[label]) {
            ctx.font='bold 48px sans-serif'
            ctx.fillText(label.toUpperCase(),256,50,490)
            ctx.fillText(scripts[label],256,108,490)
          } else ctx.fillText(label.toUpperCase(),256,90,490)
          const sign=new T.Mesh(new T.PlaneGeometry(4,1.2),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas)}))
          const {p,q}=at(x)
          sign.position.set(5.2,3.5,.08).applyQuaternion(q).add(p)
          sign.quaternion.copy(q)
          group.add(sign)
        }
      }
    }
    for(const [key,batch] of batches) {
      if(!batch.count) continue
      const mesh = new T.InstancedMesh(key===grass?blades:key<0?rock:cube,paint(Math.abs(key)),batch.count)
      mesh.instanceMatrix.array.set(batch.data.subarray(0,batch.count*16))
      batch.count=0
      if([0x674632,-0x35622a,-0x568935,-0x284b28].includes(key)) fallback.push(mesh)
      if(key===fence) details.push(mesh)
      mesh.castShadow = key!==grass&&key!==lampGlass
      mesh.receiveShadow = true
      group.add(mesh)
    }
    if(streaming) freezeChunk(group)
    return group
  }
  if(!streaming) for(let base=-800;base<train.length+600;base+=200) buildChunk(base)

  const services=(stateLine||origin||barak||assam||kashmir||train.route[0].goods?[]:traffic(place,0)).map(({kind,lane,rear,direction})=>{
    const engine=kind==='local'?'VB8':kind==='goods'?'WAG9':elevated?'E5':sand?'WDP4D':'WAP7'
    const coaches=engine==='VB8'||elevated?[]:Array(9).fill(kind==='goods'?'coal':'chair')
    const other=new Train({engine,coaches,middle:6,route:train.route})
    return {kind,lane,rear,direction,model:fleet(scene,other,dust),size:other.cars.length}
  })
  const count = train.cars.length
  const stock=fleet(scene,train,dust)
  const exhaust=train.config.engine==='Steam'?new T.InstancedMesh(
    new T.IcosahedronGeometry(1),new T.MeshBasicMaterial({transparent:true,opacity:.32,depthWrite:false}),32):null
  const puff=new T.Object3D(), soot=new T.Color(0x575451), steam=new T.Color(0xffffff)
  if(exhaust) {
    exhaust.frustumCulled=false
    scene.add(exhaust)
    for(let i=0;i<32;i++) exhaust.setColorAt(i,i<24?soot:steam)
  }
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
  head.add(air.beam)
  scene.add(head)
  const camera = new T.PerspectiveCamera(feel.fov.outside[0],1,.08,2900)
  const sparks = new T.Group()
  const glow = new T.MeshBasicMaterial({color:0xffb729})
  for(let i=0;i<28;i++) {
    const spark=new T.Mesh(cube,glow)
    spark.scale.set(.04,.04,.25)
    sparks.add(spark)
  }
  scene.add(sparks)
  // Uniforms only: base values are taken once the textures have set them.
  const wetted=[steel,0x817970,0xb5aa97,0x47464a].map(color=>({material:paint(color),metal:color===steel}))
  let dry:{color:T.Color,roughness:number}[]|undefined
  const platformLight=paint(concrete),lampLight=paint(lampGlass),windows=stock.materials[1]
  platformLight.emissive.setHex(0xffc98a)
  lampLight.emissive.setHex(0xffe2a6)
  windows.emissive.setHex(0xffd38a)
  // Track under the camera, for the blur of sleepers and ballast.
  const ground={point:new T.Vector3(),up:new T.Vector3(0,1,0),right:new T.Vector3(1,0,0),kmh:0,cut:0}
  const everything=effects()
  let launched=-9, moving=false, honks=0
  const clearance=clipGuard(train)
  const previous={eye:0,target:0,side:0,height:0}
  const from={...previous}
  let tracking=false, easing=false, opening=true
  let selected=NaN, cutTime=0, post=0
  const candidates:number[]=[]
  function preloadChunk(base:number) {
    if(!streaming||base>=train.length+600||chunks.has(base)) return
    const group=buildChunk(base)
    group.visible=false
    group.traverse(mesh=>{
      if(mesh instanceof T.InstancedMesh) mesh.computeBoundingSphere()
    })
    return group
  }
  function showChunks(focus:number,quality:number,budget=0) {
    const range=850-quality*135
    const nearest=Math.floor(focus/200)*200
    if(streaming&&budget) {
      candidates.length=0
      for(let base=Math.max(-800,nearest-800);base<train.length+600&&base<=nearest+800;base+=200) {
        if(!chunks.has(base)&&Math.abs(base+100-focus)<range) candidates.push(base)
      }
      if(candidates.length>1) candidates.sort((a,b)=>Math.abs(a+100-focus)-Math.abs(b+100-focus))
      for(let i=0;i<Math.min(budget,candidates.length);i++) buildChunk(candidates[i])
    }
    for(const [base,group] of chunks) group.visible=Math.abs(base+100-focus)<range
  }
  let paired=0, detached=0, tail=0
  const positions=new Float64Array(count+2)
  const anchorPose=at(0),carPose=at(0),truckPose=at(0)
  const lateral=new T.Vector3(),turn=new T.Quaternion(0,1,0,0)
  const roll=new T.Quaternion(),axis=new T.Vector3(0,0,1)
  let currentMid=0
  const groundPose=at(0)
  const bogie=(offset:number)=>at(currentMid+offset,truckPose)
  function freezeChunk(group:T.Group) {
    group.updateMatrixWorld(true)
    group.traverse(object=>{
      object.matrixAutoUpdate=false
      object.matrixWorldAutoUpdate=false
    })
  }
  function prepare() {
    dry=undefined
    for(const group of chunks.values()) freezeChunk(group)
    stock.prepare()
    for(const service of services) service.model.prepare()
  }
  function installFleet(model:T.Group) {
    stock.install(model)
    for(const service of services) service.model.install(model)
  }
  function update(a:Frame,b:Frame,t:number,u:Input,time:number,lean:number,quality=0,preview=false,fx=everything) {
    for(let i=0;i<b.x.length;i++) positions[i]=T.MathUtils.lerp(a.x[i]??b.x[i],b.x[i],t)
    const x=positions[0]
    if(b.x.length>count) {
      paired ||= time
      tail=positions[count]
    } else if(paired) detached ||= time
    const joining=paired && !detached && time-paired<3
    const focus=joining|| (detached && time-detached<3) ? tail : x
    if(selected!==u.camera) {
      if(tracking) opening=false
      easing=tracking&&selected<=1&&u.camera<=1&&!preview
      if(easing) Object.assign(from,previous)
      selected=u.camera
      cutTime=time
      post=x+45
      ground.cut++
    }
    const elapsed=time-cutTime
    const shot=selected===2?3+Math.floor(elapsed/9)%5:selected
    const phase=elapsed%9/9
    const length=x-positions[b.x.length-1]+23.54
    const center=x-length/2
    let target=focus+6, eye=focus-19, side=6, height=origin?4.6:3.3
    const outside=shot===1||shot<0
    const cab=shot===0||(!outside&&!!at(x,anchorPose).s.tunnel)
    if(cab) {
      eye=x+1
      target=x+55
      side=0
      height=3.5
    } else if(kashmir&&selected===2&&x>=chenab&&x<chenab+800) {
      const pan=T.MathUtils.smoothstep(x,chenab,chenab+800)
      target=x-45
      eye=target+180*(pan-.5)
      side=65+175*Math.sin(Math.PI*pan)
      height=18-85*Math.sin(Math.PI*pan)
    } else if(shot<0) {
      target=positions[-shot]-11.77
      eye=target-6
      height=4.4
    } else if(opening&&origin==='Kanyakumari'&&shot===1&&x<90) {
      const pan=1-T.MathUtils.smoothstep(x,10,90)
      eye=x-28-14*pan
      target=x-11.77+53.77*pan
      side=T.MathUtils.lerp(clearance(eye),-25,pan)
      height=4.4+13.6*pan
    } else if(focus!==x) {
      target=focus
      eye=focus-14
      side=11
      height=8
    } else if(shot===1) {
      eye=x-28
      target=x-11.77
      height=4.4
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
    // Ease along the track, keeping both endpoints relative to the moving train.
    const panorama=opening&&origin==='Kanyakumari'&&shot===1&&x<90
    if(outside&&!panorama) {
      side=clearance(eye)
      height=Math.min(height,4.6)
    }
    tracking=!preview
    if(easing&&elapsed<.6) {
      const mix=T.MathUtils.smoothstep(elapsed,0,.6)
      // Slide sideways in front of the nose for the cab leg.
      const travel=cab?T.MathUtils.smoothstep(elapsed,0,.48):
        from.side===0?T.MathUtils.smoothstep(elapsed,.12,.6):mix
      eye=T.MathUtils.lerp(x+from.eye,eye,travel)
      target=T.MathUtils.lerp(x+from.target,target,mix)
      const slide=cab?T.MathUtils.smoothstep(elapsed,.48,.6):
        from.side===0?T.MathUtils.smoothstep(elapsed,0,.12):mix
      side=T.MathUtils.lerp(from.side,side,slide)
      height=T.MathUtils.lerp(from.height,height,mix)
    } else easing=false
    if(easing) side=Math.min(side,clearance(eye))
    previous.eye=eye-x
    previous.target=target-x
    previous.side=side
    previous.height=height
    showChunks((eye+target)/2,quality,preview&&chunks.size===0?2:1)
    const anchor=at(eye,anchorPose)
    camera.position.set(side+lean*(cab?.65:2),height,0).applyQuaternion(anchor.q).add(anchor.p)
    showValley(camera.position,2,quality>=2)
    const aim=at(target,anchorPose).p
    aim.y+=cab?2.6:2
    camera.lookAt(aim)
    const pace=Math.min(1,b.speed/160)
    if(b.speed>.4&&!moving) launched=time
    moving=b.speed>.2
    if(fx.shake&&!origin) {
      // A bump at each 13 m rail joint, so the beat quickens with the train.
      const joint=(x/13%1+1)%1,bump=Math.exp(-joint*7)*Math.sin(joint*26)
      const amount=cab?1:.55
      camera.position.y+=amount*pace*(.016*bump+.006*Math.sin(time*17))
      camera.rotateZ(amount*pace*(.0026*Math.sin(x*.11+time*1.3)+.0009*bump))
      camera.rotateX(amount*pace*.0012*bump)
    }
    const jolt=time-launched
    if(cab&&jolt<2) camera.translateZ(-.16*Math.exp(-jolt*2.6)*Math.sin(jolt*8))
    const [slowView,fastView]=feel.fov[cab?'cab':'outside']
    const eased=fx.fov?T.MathUtils.smoothstep(b.speed,15,feel.fov.fullAt):0
    const fov=slowView+(fastView-slowView)*eased+(origin&&fx.fov?12*T.MathUtils.smoothstep(b.speed,150,500):0)
    if(Math.abs(camera.fov-fov)>.01) {
      camera.fov=fov
      camera.updateProjectionMatrix()
    }
    at(focus,groundPose)
    ground.point.copy(groundPose.p)
    ground.up.set(0,1,0).applyQuaternion(groundPose.q)
    ground.right.set(1,0,0).applyQuaternion(groundPose.q)
    ground.kmh=fx.blur&&focus===x?b.speed:0
    for(const item of details) item.visible=fx.details
    const seconds=T.MathUtils.lerp(a.seconds,b.seconds,t)
    const covered=!!at(outside?eye:x,groundPose).s.tunnel
    if(desert) shimmer.value=time*5
    air.update(plan,seconds,time,camera.position,u.light,cab,covered,quality)
    light()
    if(u.horn!==honks) {
      if(u.horn>honks) life.horn(x,time)
      honks=u.horn
    }
    life.update(focus,time)
    const rear=place==='Plains'?occupied(seconds+b.headStart):Infinity
    for(const signal of signals) {
      const size=1+.7*air.mood.dark+.5*air.mood.fog
      for(const light of signal.lights) if(light.scale.x!==size) {
        light.scale.setScalar(size)
        light.updateMatrix()
        light.updateMatrixWorld(true)
      }
      const state=aspect(signal.x,rear)
      signal.lights[0].visible=state==='red'
      signal.lights[1].visible=state.includes('yellow')
      signal.lights[2].visible=state==='green'
      signal.lights[3].visible=state==='double yellow'
    }
    for(const {kind,lane,rear:start,direction,model,size} of services) {
      const rear=trafficRear(kind,start,kind==='local'?seconds+b.headStart:seconds)
      model.reset()
      for(let i=0;i<size;i++) {
        const mid=rear+direction*(size-i-.5)*23.54
        if(Math.abs(mid-focus)>560) continue
        const {p,q}=at(mid,carPose)
        p.add(lateral.set(lane,0,0).applyQuaternion(q))
        if(direction<0) q.multiply(turn)
        model.car(i,p,q,detail(p.distanceTo(camera.position),quality))
      }
    }
    stock.reset()
    if(exhaust) exhaust.visible=false
    for(let i=0;i<count+2;i++) {
      if(i>=count&&(!paired||(detached&&time-detached>=7))) continue
      const front=i<count?positions[i]:tail-(i-count)*23.54-
        (detached?(time-detached)**2:Math.max(0,3-(time-paired))**2)
      const mid=front-11.77
      currentMid=mid
      const {p,q,s}=at(mid,carPose)
      const distance=p.distanceTo(camera.position)
      if(distance>570) continue
      if(s.radius) q.multiply(roll.setFromAxisAngle(axis,Math.sin(time*3+i)*.016*b.speed/45))
      const spacing=i+1<b.x.length?positions[i]-positions[i+1]:undefined
      stock.car(i,p,q,preview?2:detail(distance,quality),bogie,b.forces[i],spacing)
      if(!i) {
        if(exhaust) {
          exhaust.visible=true
          exhaust.position.copy(p)
          exhaust.quaternion.copy(q)
          const load=b.notch/8
          exhaust.count=load && b.speed<7?32:24
          for(let j=0;j<exhaust.count;j++) {
            const vent=j>=24
            const age=(time*(vent?1.8:.65)+j/(vent?8:24))%1
            if(vent) puff.position.set((j%2?1:-1)*(1.48+age*2),.85+age*.55,-8.4+age)
            else puff.position.set(Math.sin(j*7)*age,4.48+age*(2+load*4),-9.8+age*(1+b.speed*.31))
            puff.scale.setScalar((vent?.42:.36+load*.95)*(.42+age)*Math.min(1,(1-age)*5))
            puff.updateMatrix()
            exhaust.setMatrixAt(j,puff.matrix)
          }
          exhaust.instanceMatrix.needsUpdate=true
        }
        head.position.set(0,0,-11.77).applyQuaternion(q).add(p)
        head.quaternion.copy(q)
      }
    }
    // Keep the light in the shader's light list when it is switched off.
    lamp.intensity=u.light?2400+5200*air.mood.dark:0
    for(const child of head.children) if(child instanceof T.Sprite) child.visible=u.light&&!cab
    sparks.visible=b.slip
    sparks.position.copy(at(x-3.77,anchorPose).p)
    sparks.quaternion.copy(head.quaternion)
    if(b.slip) for(let i=0;i<sparks.children.length;i++)
      sparks.children[i].position.set((i%2?1:-1)*(1+Math.random()),.2+Math.random()*.65,Math.random()*4)
  }
  function light() {
    const {rain,dark,bright}=air.mood
    dry??=wetted.map(({material})=>({color:material.color.clone(),roughness:material.roughness}))
    wetted.forEach(({material,metal},i)=>{
      material.color.copy(dry![i].color).multiplyScalar(1-(metal?.42:.36)*rain)
      material.roughness=T.MathUtils.lerp(dry![i].roughness,metal?.1:.42,rain)
    })
    platformLight.emissiveIntensity=.13*dark
    lampLight.emissiveIntensity=2.6*dark
    windows.emissiveIntensity=.55*dark
    for(const material of unlit) material.color.setScalar(.05+.95*bright)
  }
  function onPaint(setup:(material:T.MeshStandardMaterial)=>void) {
    setupPaint=setup
    for(const material of materials.values()) setup(material)
  }
  return {scene,camera,showValley,prepare,update,showChunks,preloadChunk,at,plants,stock,paint,materials,onPaint,installFleet,
    mood:air.mood,overlays:air.overlays,life,ground,unlit}
}
