import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import dracoJS from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import basisJS from 'three/examples/jsm/libs/basis/basis_transcoder.js?url'
import basisWasm from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url'
import type { buildScene } from './scene'

const root='./locopilot/'
const binaries:Record<string,string>={
  'draco_wasm_wrapper.js':dracoJS,'draco_decoder.wasm':dracoWasm,
  'basis_transcoder.js':basisJS,'basis_transcoder.wasm':basisWasm,
}

export function scenery(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>,sky:T.Object3D) {
  const manager=new T.LoadingManager().setURLModifier(url=>binaries[url]??url)
  const draco=new DRACOLoader(manager).setWorkerLimit(2)
  const models=new GLTFLoader(manager).setDRACOLoader(draco)
  const ktx=new KTX2Loader(manager).detectSupport(renderer)
  const loader=new T.TextureLoader()
  const {scene,paints,stock,plants}=world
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
    const m=paints.get(color)
    if(!m) return
    const maps=(await surface(name)).map(t=>{
      const copy=own(t.clone())
      copy.repeat.set(repeat,terrain?repeat:1)
      return copy
    })
    if(closed) return
    ;[m.map,m.normalMap,m.roughnessMap]=maps
    m.bumpMap=null
    if(name!=='brown_mud') m.color.setScalar(terrain?1.18:.96)
    m.roughness=.93
    m.needsUpdate=true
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
  const wind={value:0}
  async function plant(name:string,bush:boolean) {
    const model=await loadModel(name)
    if(closed) return
    const meshes=model.children.filter((o):o is T.Mesh=>o instanceof T.Mesh)
    const parts=bush?meshes.filter(mesh=>mesh.name.startsWith('wild_rooibos_bush_a')):meshes
    const bounds=new T.Box3()
    for(const mesh of parts) bounds.expandByObject(mesh)
    const center=bounds.getCenter(new T.Vector3())
    const scale=1/(bounds.max.y-bounds.min.y)
    for(const part of parts) {
      const material=part.material as T.MeshStandardMaterial
      material.side=T.DoubleSide
      if(material.transparent) {
        material.transparent=false
        material.alphaTest=.38
      }
      material.onBeforeCompile=shader=>{
        shader.uniforms.wind=wind
        shader.vertexShader='uniform float wind;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n transformed.x+=.014*position.y*sin(wind+instanceMatrix[3].z*.31+position.y*.5);')
      }
      const geometry=part.geometry as T.BufferGeometry
      geometry.applyMatrix4(part.matrixWorld).translate(-center.x,-bounds.min.y,-center.z).scale(scale,scale,scale)
      for(const {group,trees,bushes,fallback} of plants) {
        const list=bush?bushes:trees
        if(!list.length) continue
        const batch=new T.InstancedMesh(geometry,material,list.length)
        list.forEach((matrix,i)=>batch.setMatrixAt(i,matrix))
        batch.castShadow=true
        group.add(batch)
        if(!bush) fallback.forEach(mesh=>mesh.visible=false)
      }
    }
  }
  const ready=Promise.allSettled([
    new HDRLoader().loadAsync(root+'kloofendal_38d_partly_cloudy.hdr').then(map=>{
      own(map)
      if(closed) return
      map.mapping=T.EquirectangularReflectionMapping
      scene.background=scene.environment=map
      scene.backgroundIntensity=world.coast?.48:.76
      sky.visible=false
    }),
    loadModel('fleet').then(model=>{if(!closed) stock.install(model)}),
    Promise.all([ktx.loadAsync(root+'grime.ktx2'),surface('rust_coarse_01')]).then(([map,rust])=>{
      own(map)
      if(closed) return
      const m=stock.materials[0]
      m.roughnessMap=map
      m.normalMap=rust[1]
      m.normalScale.setScalar(.12)
      m.needsUpdate=true
    }),
    plant('tree_small_02',false),plant('wild_rooibos_bush',true),
    paint(0x817970,'gravel',2),paint(0xb5aa97,'concrete_floor',2),
    paint(0xc7bba5,'concrete_floor',2),paint(0x91492c,'rust_coarse_01',1),
    paint(0x52616a,'metal_plate',1),paint(0x484748,'rock_face',2),
    paint(0x879a40,'grass_ground',42,true),paint(0x586a36,'grass_ground',42,true),
    paint(0x79883e,'grass_ground',4),paint(0xe8b06a,'brown_mud',36),
  ]).then(results=>{
    for(const result of results) if(result.status==='rejected') console.warn('Loco Pilot asset unavailable',result.reason)
    draco.dispose()
    ktx.dispose()
  })
  return {ready,wind,dispose(){
    closed=true
    resources.forEach(item=>item.dispose())
    resources.clear()
  }}
}
