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
  level=0
  private start=0
  private frames=0
  sample(time:number) {
    if(!this.frames) this.start=time
    if(++this.frames===46) {
      const ms=(time-this.start)/45
      if(ms>17.8) this.level=Math.min(2,this.level+1)
      else if(ms<13) this.level=Math.max(0,this.level-1)
      this.frames=0
    }
    return this.level
  }
}

export function pipeline(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>) {
  const {scene,camera,materials,coast}=world
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  const sky=new Sky()
  sky.scale.setScalar(3200)
  sky.material.uniforms.sunPosition.value.set(48,75,-32)
  sky.material.uniforms.turbidity.value=coast?14:6
  const pmrem=new T.PMREMGenerator(renderer)
  const skyScene=new T.Scene()
  skyScene.add(sky)
  const env=pmrem.fromScene(skyScene,.04,.1,1500)
  scene.environment=env.texture
  scene.environmentIntensity=coast?.44:.64
  scene.add(sky)
  pmrem.dispose()
  const csm=new CSM({camera,parent:scene,cascades:2,maxFar:180,shadowMapSize:1024,
    lightDirection:new T.Vector3(-48,-75,32).normalize(),lightIntensity:coast?1.65:3.1})
  for(const sun of csm.lights) {
    sun.color.setHex(0xffedcc)
    sun.shadow.normalBias=.028
  }
  for(const m of materials) csm.setupMaterial(m)
  const assets=scenery(renderer,world,sky)
  const composer=new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene,camera))
  const ao=new SSAOPass(scene,camera,512,512,12)
  ao.kernelRadius=6
  ao.minDistance=.0001
  ao.maxDistance=.003
  composer.addPass(ao)
  composer.addPass(new SMAAPass())
  composer.addPass(new OutputPass())
  let width=0,height=0,lastShadow=-Infinity
  function draw(clientWidth:number,clientHeight:number,level:number,time:number) {
    const scale=level===0?1:level===1?.85:.7
    const w=Math.round(clientWidth*scale),h=Math.round(clientHeight*scale)
    if(!w||!h) return
    if(width!==w||height!==h) {
      width=w
      height=h
      renderer.setSize(w,h,false)
      composer.setSize(w,h)
      ao.setSize(Math.ceil(w/2),Math.ceil(h/2))
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      csm.updateFrustums()
    }
    ao.enabled=level===0
    assets.wind.value=time*.0016
    sky.position.copy(camera.position)
    camera.updateMatrixWorld()
    // Keep the light matrices in sync with their maps on skipped shadow frames.
    renderer.shadowMap.autoUpdate=false
    if(time-lastShadow>=25+level*12) {
      lastShadow=time
      csm.update()
      renderer.shadowMap.needsUpdate=true
    }
    composer.render()
  }
  let closed=false
  const ready=Promise.all([assets.ready,world.showValley.ready]).then(async()=>{
    if(closed) return
    world.prepare()
    world.showChunks(0,0)
    world.showValley(camera.position,Infinity)
    const textures=new Set<T.Texture>()
    scene.traverse(object=>{
      if(object instanceof T.Mesh || object instanceof T.Sprite || object instanceof T.LineSegments)
        for(const material of Array.isArray(object.material)?object.material:[object.material])
          for(const value of Object.values(material)) if(value instanceof T.Texture && !value.isRenderTargetTexture) textures.add(value)
    })
    if(scene.environment && !scene.environment.isRenderTargetTexture) textures.add(scene.environment)
    for(const texture of textures) renderer.initTexture(texture)
    await renderer.compileAsync(scene,camera)
    if(!closed) draw(renderer.domElement.clientWidth,renderer.domElement.clientHeight,0,performance.now())
  })
  function dispose() {
    closed=true
    world.showValley.dispose()
    for(const pass of composer.passes) pass.dispose()
    assets.dispose()
    composer.dispose()
    csm.dispose()
    disposeScene(scene)
    env.dispose()
    renderer.dispose()
  }
  return {draw,dispose,ready}
}
