import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CachedDracoLoader } from './decoded'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import dracoJS from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import type { buildScene } from './scene'

const root='./locopilot/'
const binaries:Record<string,string>={
  'draco_wasm_wrapper.js':dracoJS,'draco_decoder.wasm':dracoWasm,
}

async function grime(signal:AbortSignal) {
  const response=await fetch(root+'grime-r8.bin',{signal})
  if(!response.ok) throw Error('Could not load locomotive roughness')
  const data=new Uint8Array(await response.arrayBuffer())
  const view=new DataView(data.buffer)
  const width=view.getUint16(0,true), height=view.getUint16(2,true)
  const mips:{data:Uint8Array,width:number,height:number}[]=[]
  let offset=4
  for(let w=width,h=height;offset<data.length;w=Math.max(1,w>>1),h=Math.max(1,h>>1)) {
    const size=w*h
    if(offset+size>data.length) throw Error('Invalid locomotive roughness mip')
    const pixels=new Uint8Array(size*2)
    for(let i=0;i<size;i++) pixels[i*2+1]=data[offset+i]
    mips.push({width:w,height:h,data:pixels})
    offset+=size
  }
  const texture=new T.DataTexture(mips[0].data,width,height,T.RGFormat)
  texture.mipmaps=mips as unknown as typeof texture.mipmaps
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

export function scenery(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>,sky:T.Object3D,setupShadow:(m:T.Material)=>void) {
  const manager=new T.LoadingManager().setURLModifier(url=>binaries[url]??url)
  const draco=new CachedDracoLoader(manager).setWorkerLimit(2)
  const models=new GLTFLoader(manager).setDRACOLoader(draco)
  const request=new AbortController()
  const loader=new T.TextureLoader()
  const {scene,stock,plants}=world
  const upgrades:(()=>void)[]=[]
  const plantUpdates:(()=>void)[]=[]
  let closed=false
  const resources=new Set<T.Texture|T.BufferGeometry|T.Material>()
  function own<R extends T.Texture|T.BufferGeometry|T.Material>(item:R) {
    if(closed) item.dispose()
    else resources.add(item)
    return item
  }
  const sets=new Map<string,Promise<T.Texture[]>>()
  function surface(name:string) {
    if(!sets.has(name)) sets.set(name,Promise.all(['Diffuse','nor_gl','Rough'].map(async suffix=>{
      const map=own(await loader.loadAsync(root+name+'_'+suffix+'.jpg'))
      map.wrapS=map.wrapT=T.RepeatWrapping
      map.anisotropy=4
      if(suffix==='Diffuse') map.colorSpace=T.SRGBColorSpace
      return map
    })))
    return sets.get(name)!
  }
  async function paint(color:number,name:string,repeat:number,terrain=false) {
    const m=world.paint(color)
    setupShadow(m)
    const maps=(await surface(name)).map(t=>{
      const copy=own(t.clone())
      copy.repeat.set(repeat,terrain?repeat:1)
      return copy
    })
    if(closed) return
    upgrades.push(()=>{
      ;[m.map,m.normalMap,m.roughnessMap]=maps
      m.bumpMap=null
      if(name!=='brown_mud') m.color.setScalar(terrain?1.18:.96)
      m.roughness=.93
      m.needsUpdate=true
    })
    if(!terrain) return
    const [soil,normal]=await surface('brown_mud')
    const shadow=m.onBeforeCompile
    m.customProgramCacheKey=()=> 'lp-ground'
    m.onBeforeCompile=(shader,r)=>{
      shadow.call(m,shader,r)
      shader.uniforms.soil={value:soil}
      shader.uniforms.soilNormal={value:normal}
      shader.fragmentShader='uniform sampler2D soil, soilNormal;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`#include <map_fragment>
          float patchWeight=smoothstep(.24,.74,sin(vMapUv.x*.61+sin(vMapUv.y))*.32+
            cos(vMapUv.y*.52)*.34+diffuseColor.r);
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(soil,vMapUv*.63).rgb,patchWeight);`)
        .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps
          .replaceAll('texture2D( normalMap, vNormalMapUv )','mix(texture2D(normalMap,vNormalMapUv),texture2D(soilNormal,vMapUv*.63),patchWeight)'))
    }
    m.needsUpdate=true
  }
  async function rockFaces() {
    const m=world.paint(0x484748)
    await paint(0x484748,'rock_face',2)
    const [cliff,wall]=await Promise.all(['rock_face_03','rock_wall_02'].map(async name=>{
      const map=own(await loader.loadAsync(root+name+'_Diffuse.jpg'))
      map.wrapS=map.wrapT=T.RepeatWrapping
      map.colorSpace=T.SRGBColorSpace
      return map
    }))
    if(closed) return
    const shadow=m.onBeforeCompile
    m.customProgramCacheKey=()=> 'lp-rock'
    m.onBeforeCompile=(shader,r)=>{
      shadow.call(m,shader,r)
      shader.uniforms.cliff={value:cliff}
      shader.uniforms.wall={value:wall}
      const varying='varying vec3 rockPosition;\n'
      shader.vertexShader=varying+shader.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n rockPosition=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;')
      shader.fragmentShader=varying+`uniform sampler2D cliff, wall;
        vec3 stone(sampler2D tex,vec3 p,vec3 w){
          return texture2D(tex,p.yz).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;
        }
        `+shader.fragmentShader.replace('#include <map_fragment>',`
          vec3 w=abs(cross(dFdx(rockPosition),dFdy(rockPosition)));
          w*=w;
          w/=max(dot(w,vec3(1.)),1.e-18);
          vec3 p=rockPosition*.13;
          float blend=.5+.5*sin(p.x*.47+sin(p.y)+cos(p.z*.57));
          vec3 base=mix(stone(map,p,w),stone(cliff,p*1.63,w),blend);
          diffuseColor.rgb*=mix(base,stone(wall,p*.73,w),smoothstep(.1,1.,sin(p.z*.82+p.y*.55)));
        `)
    }
    m.needsUpdate=true
  }
  async function loadModel(name:string) {
    const {scene:model}=await models.loadAsync(root+name+'.glb')
    model.updateMatrixWorld()
    model.traverse(child=>{
      if(!(child instanceof T.Mesh)) return
      own(child.geometry)
      const m=own(child.material as T.MeshStandardMaterial)
      for(const value of Object.values(m)) if(value instanceof T.Texture) own(value)
    })
    return model
  }
  const portraits:T.WebGLRenderTarget[]=[]
  const wind={value:0}
  async function plant(name:string,bush:boolean) {
    const alphaName=bush?'wild_rooibos_bush_alpha':'tree_small_02_leaves_alpha'
    const [model,opacity]=await Promise.all([loadModel(name),
      loader.loadAsync(root+alphaName+'.png').then(own)])
    if(closed) return
    opacity.flipY=false
    opacity.anisotropy=4
    const meshes:T.Mesh[]=[]
    model.traverse(o=>{if(o instanceof T.Mesh) meshes.push(o)})
    const parts=bush?meshes.filter(mesh=>mesh.name.startsWith('wild_rooibos_bush_a')):meshes
    const bounds=new T.Box3()
    for(const mesh of parts) bounds.expandByObject(mesh)
    const center=bounds.getCenter(new T.Vector3())
    const scale=1/(bounds.max.y-bounds.min.y)
    if(!parts.length) return
    // Capture one transparent front view of the normalized scan for crossed cards.
    const portrait=new T.Scene()
    portrait.add(new T.HemisphereLight(0xfff8dc,0x858876,2.4))
    const view=new T.OrthographicCamera(-1,1,1,0,.1,8)
    view.position.z=4
    const target=new T.WebGLRenderTarget(256,128)
    portraits.push(target)
    for(const part of parts) {
      const material=part.material as T.MeshStandardMaterial
      material.side=T.DoubleSide
      if(material.transparent) {
        material.transparent=false
        material.alphaMap=opacity
        material.alphaTest=.35
      }
      material.onBeforeCompile=shader=>{
        shader.uniforms.wind=wind
        shader.vertexShader='uniform float wind;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n transformed.x+=.014*position.y*sin(wind+instanceMatrix[3].z*.31+position.y*.5);')
      }
      const geometry=part.geometry as T.BufferGeometry
      geometry.applyMatrix4(part.matrixWorld).translate(-center.x,-bounds.min.y,-center.z).scale(scale,scale,scale)
      portrait.add(new T.Mesh(geometry,material.clone()))
    }
    const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
    renderer.setClearColor(0,0)
    renderer.setRenderTarget(target)
    renderer.render(portrait,view)
    renderer.setRenderTarget(null)
    renderer.setClearColor(clear,alpha)
    portrait.traverse(o=>{if(o instanceof T.Mesh) o.material.dispose()})
    const card=own(new T.PlaneGeometry(2,1).translate(0,.5,0))
    const leaves=own(new T.MeshBasicMaterial({map:target.texture,side:T.DoubleSide,alphaTest:.36}))
    const cross=new T.Matrix4().makeRotationY(Math.PI/2)
    const planted=new Set<T.Group>()
    plantUpdates.push(()=>{
      const chunk=plants.find(({group})=>group.visible&&!planted.has(group))
      if(!chunk) return
      const {group,trees,bushes,fallback}=chunk
      planted.add(group)
      const list=bush?bushes:trees
      if(!list.length) return
      const lod=new T.LOD(),near=new T.Group()
      const center=new T.Vector3().setFromMatrixPosition(list[list.length>>1])
      lod.position.copy(center)
      const local=new T.Matrix4().makeTranslation(-center.x,-center.y,-center.z)
      const transforms=list.map(m=>m.clone().premultiply(local))
      for(const part of parts) {
        const batch=new T.InstancedMesh(part.geometry,part.material,list.length)
        transforms.forEach((matrix,i)=>batch.setMatrixAt(i,matrix))
        batch.castShadow=true
        near.add(batch)
      }
      const far=new T.InstancedMesh(card,leaves,list.length*2)
      transforms.forEach((matrix,i)=>{
        far.setMatrixAt(2*i,matrix)
        far.setMatrixAt(2*i+1,matrix.multiply(cross))
      })
      lod.addLevel(near,0)
      lod.addLevel(far,bush?165:275,.1)
      group.add(lod)
      if(!bush) fallback.forEach(mesh=>mesh.visible=false)
    })
  }
  const ready=Promise.allSettled([
    new HDRLoader().loadAsync(root+'kloofendal_38d_partly_cloudy.hdr').then(map=>{
      own(map)
      if(closed) return
      upgrades.push(()=>{
        map.mapping=T.EquirectangularReflectionMapping
        scene.background=scene.environment=map
        scene.backgroundIntensity=world.coast?.48:.76
        sky.visible=false
      })
    }),
    loadModel('fleet').then(model=>{
      if(!closed) upgrades.push(()=>stock.install(model))
      performance.mark('locopilot:fleet-decoded')
    }),
    Promise.all([grime(request.signal).then(own),surface('rust_coarse_01')]).then(([map,rust])=>{
      if(closed) return
      performance.mark('locopilot:roughness-loaded')
      upgrades.push(()=>{
        const m=stock.materials[0]
        m.roughnessMap=map
        m.normalMap=rust[1]
        m.normalScale.setScalar(.12)
        m.needsUpdate=true
      })
    }),
    plant('tree_small_02',false),plant('wild_rooibos_bush',true),
    paint(0x817970,'gravel',2),paint(0xb5aa97,'concrete_floor',2),
    paint(0xc7bba5,'concrete_floor',2),paint(0x91492c,'rust_coarse_01',1),
    paint(0x52616a,'metal_plate',1),rockFaces(),
    paint(0x879a40,'grass_ground',42,true),paint(0x586a36,'grass_ground',42,true),
    paint(0x79883e,'grass_ground',4),paint(0xe8b06a,'brown_mud',36),
  ]).then(results=>{
    if(!closed) {
      for(const result of results) if(result.status==='rejected') console.warn('Loco Pilot asset unavailable',result.reason)
      performance.mark('locopilot:scenery-loaded')
    }
    draco.dispose()
  })
  return {ready,wind,update(){
    upgrades.shift()?.()
    for(const update of plantUpdates) update()
  },dispose(){
    closed=true
    request.abort()
    resources.forEach(item=>item.dispose())
    portraits.forEach(target=>target.dispose())
    resources.clear()
  }}
}
