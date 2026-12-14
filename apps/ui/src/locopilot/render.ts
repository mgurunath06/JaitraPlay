import * as T from 'three'
import { scenery } from './assets'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { CSM } from 'three/examples/jsm/csm/CSM.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { buildScene } from './scene'

export function disposeScene(scene:T.Scene) {
  scene.traverse(o=>{
    if(o instanceof T.InstancedMesh) o.dispose()
    if(o instanceof T.Mesh||o instanceof T.LineSegments||o instanceof T.Sprite) {
      o.geometry.dispose()
      for(const material of Array.isArray(o.material)?o.material:[o.material]) {
        material.map?.dispose()
        material.dispose()
      }
    }
    if(o instanceof T.DirectionalLight) o.dispose()
  })
}

export class Quality {
  private start=0
  private previous=0
  private frames=0
  private slow=0
  constructor(public level=0) {}
  sample(time:number) {
    if(!this.frames) this.start=time
    else if(time-this.previous>19) this.slow++
    this.previous=time
    if(++this.frames===46) {
      const ms=(time-this.start)/45
      if(ms>17.8||this.slow>=2) this.level=Math.min(2,this.level+1)
      else if(ms<13&&!this.slow) this.level=Math.max(0,this.level-1)
      this.frames=0
      this.slow=0
    }
    return this.level
  }
}

export function pipeline(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>) {
  const {scene,camera,materials,coast}=world
  renderer.toneMapping=T.ACESFilmicToneMapping
  const sun=new T.DirectionalLight(0xffedcc,2)
  sun.position.set(48,75,-32)
  scene.add(sun)
  let sky:Sky|undefined, csm:CSM|undefined
  let assets:ReturnType<typeof scenery>|undefined, composer:EffectComposer|undefined, ao:SSAOPass|undefined
  const shadowMaterials=new Set<T.Material>()
  const previewMaterials=new Map<T.MeshStandardMaterial,T.MeshBasicMaterial>()
  const previewObjects=new Map<T.Mesh,T.MeshStandardMaterial>()
  let width=0,height=0,lastShadow=-Infinity
  function drawPreview() {
    scene.traverseVisible(object=>{
      if(!(object instanceof T.Mesh)||!(object.material instanceof T.MeshStandardMaterial)) return
      const main=object.material
      let preview=previewMaterials.get(main)
      if(!preview) {
        preview=new T.MeshBasicMaterial({color:main.color,vertexColors:main.vertexColors,side:main.side})
        previewMaterials.set(main,preview)
      }
      previewObjects.set(object,main)
      object.material=preview
    })
    try { renderer.render(scene,camera) }
    finally {
      for(const [object,main] of previewObjects) object.material=main
      previewObjects.clear()
    }
  }
  function startDetails() {
    for(const material of previewMaterials.values()) material.dispose()
    previewMaterials.clear()
    sky=new Sky()
    sky.scale.setScalar(3200)
    sky.material.uniforms.sunPosition.value.set(48,75,-32)
    sky.material.uniforms.turbidity.value=coast?14:6
    scene.add(sky)
    scene.environmentIntensity=coast?.44:.64
    csm=new CSM({camera,parent:scene,cascades:2,maxFar:180,shadowMapSize:1024,
      lightDirection:new T.Vector3(-48,-75,32).normalize(),lightIntensity:coast?1.65:3.1})
    for(const light of csm.lights) {
      light.color.setHex(0xffedcc)
      light.shadow.normalBias=.028
    }
    scene.remove(sun)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    composer=new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene,camera))
    ao=new SSAOPass(scene,camera,512,512,12)
    ao.kernelRadius=6
    ao.minDistance=.0001
    ao.maxDistance=.003
    composer.addPass(ao)
    composer.addPass(new SMAAPass())
    composer.addPass(new OutputPass())
    // Register shadow hooks before async material upgrades wrap them.
    for(const material of world.stock.materials) setupShadow(material)
    assets=scenery(renderer,world,sky,setupShadow)
    width=height=0
  }
  function setupShadow(material:T.Material) {
    if(!csm||shadowMaterials.has(material)) return
    shadowMaterials.add(material)
    csm.setupMaterial(material)
    material.needsUpdate=true
  }
  function draw(clientWidth:number,clientHeight:number,level:number,time:number):boolean {
    const scale=composer?(level===0?1:level===1?.85:.7):.55
    const w=Math.round(clientWidth*scale),h=Math.round(clientHeight*scale)
    if(!w||!h) return false
    if(assets) {
      for(const material of materials.values()) setupShadow(material)
      assets.update()
      assets.wind.value=time*.0016
    }
    if(width!==w||height!==h) {
      width=w
      height=h
      renderer.setSize(w,h,false)
      composer?.setSize(w,h)
      ao?.setSize(Math.ceil(w/2),Math.ceil(h/2))
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      csm?.updateFrustums()
    }
    if(ao) ao.enabled=level===0
    sky?.position.copy(camera.position)
    camera.updateMatrixWorld()
    // Keep the light matrices in sync with their maps on skipped shadow frames.
    renderer.shadowMap.autoUpdate=false
    if(csm&&time-lastShadow>=25+level*12) {
      lastShadow=time
      csm.update()
      renderer.shadowMap.needsUpdate=true
    }
    if(composer) composer.render()
    else drawPreview()
    return true
  }
  function dispose() {
    world.showValley.dispose()
    for(const pass of composer?.passes??[]) pass.dispose()
    assets?.dispose()
    composer?.dispose()
    csm?.dispose()
    for(const material of previewMaterials.values()) material.dispose()
    disposeScene(scene)
    sun.dispose()
    renderer.dispose()
  }
  return {draw,dispose,startDetails}
}
