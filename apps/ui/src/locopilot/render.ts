import * as T from 'three'
import { environmentSize, scenery, type sceneryFiles } from './assets'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { CSM } from 'three/examples/jsm/csm/CSM.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js'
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

export function pipeline(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>,files?:ReturnType<typeof sceneryFiles>) {
  const {scene,camera,materials,coast}=world
  // Link status is polled during warm-up. Keep synchronous shader logs in development.
  renderer.debug.checkShaderErrors=import.meta.env.DEV
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  const csm=new CSM({camera,parent:scene,cascades:2,maxFar:180,shadowMapSize:512,
    lightDirection:new T.Vector3(-48,-75,32).normalize(),lightIntensity:coast?1.65:3.1})
  for(const light of csm.lights) {
    light.color.setHex(0xffedcc)
    light.shadow.normalBias=.028
  }
  world.onPaint(material=>csm.setupMaterial(material))
  for(const material of world.stock.materials) csm.setupMaterial(material)

  const sky=new Sky()
  sky.scale.setScalar(3200)
  sky.material.uniforms.sunPosition.value.set(48,75,-32)
  sky.material.uniforms.turbidity.value=coast?14:6
  scene.add(sky)
  scene.environmentIntensity=coast?.44:.64

  const composer=new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene,camera))
  const ao=new SSAOPass(scene,camera,512,512,12)
  ao.kernelRadius=6
  ao.minDistance=.0001
  ao.maxDistance=.003
  composer.addPass(ao)
  const smaa=new SMAAPass() as SMAAPass&{
    _materialEdges:T.ShaderMaterial,_materialWeights:T.ShaderMaterial,_materialBlend:T.ShaderMaterial
  }
  composer.addPass(smaa)
  const output=new ShaderPass(new T.RawShaderMaterial({
    ...OutputShader,
    uniforms:T.UniformsUtils.clone(OutputShader.uniforms),
    defines:{SRGB_TRANSFER:'',ACES_FILMIC_TONE_MAPPING:''},
  }))
  composer.addPass(output)
  const assets=scenery(world,files)
  let environment:T.Texture|undefined
  let placeholder:T.WebGLRenderTarget|undefined
  let width=0,height=0,lastShadow=-Infinity
  let closed=false,warming=false
  const depthPrograms=new Map<string,T.MeshDepthMaterial>()

  async function warmPost() {
    const geometry=new T.PlaneGeometry()
    const quad=new T.Group()
    for(const material of [ao.ssaoMaterial,ao.blurMaterial,ao.copyMaterial,
      smaa._materialEdges,smaa._materialWeights,smaa._materialBlend]) {
      quad.add(new T.Mesh(geometry,material))
    }
    const view=new T.OrthographicCamera()
    renderer.setRenderTarget(composer.readBuffer)
    const effects=renderer.compileAsync(quad,view)
    const normals=new T.Group()
    normals.add(new T.Mesh(geometry,ao.normalMaterial),new T.InstancedMesh(geometry,ao.normalMaterial,1))
    renderer.setRenderTarget(ao.normalRenderTarget)
    const normalPass=renderer.compileAsync(normals,camera,scene)
    renderer.setRenderTarget(null)
    const outputPass=renderer.compileAsync(new T.Mesh(geometry,output.material),view)
    await Promise.all([effects,normalPass,outputPass])
    geometry.dispose()
  }

  async function warmShadows() {
    const casters=new T.Group()
    scene.traverse(object=>{
      if(!(object instanceof T.InstancedMesh)||!object.castShadow||Array.isArray(object.material)) return
      const source=object.material as T.MeshStandardMaterial
      const side=source.shadowSide??(source.side===T.DoubleSide?T.DoubleSide:T.BackSide)
      const key=[side,source.map?.channel,source.alphaMap?.channel,source.alphaTest>0].join(',')
      if(depthPrograms.has(key)) return
      const depth=new T.MeshDepthMaterial({
        depthPacking:T.RGBADepthPacking,side,map:source.map,alphaMap:source.alphaMap,alphaTest:source.alphaTest,
      })
      depthPrograms.set(key,depth)
      casters.add(new T.InstancedMesh(object.geometry,depth,1))
    })
    const shadows=new T.WebGLRenderTarget(1,1)
    renderer.setRenderTarget(shadows)
    const compiled=renderer.compileAsync(casters,camera,scene)
    renderer.setRenderTarget(null)
    await compiled
    shadows.dispose()
  }

  function draw(clientWidth:number,clientHeight:number,level:number,time:number):boolean {
    const scale=level===0?1:level===1?.85:.7
    const w=Math.round(clientWidth*scale),h=Math.round(clientHeight*scale)
    if(!w||!h) return false
    assets.update()
    assets.wind.value=time*.0016
    if(width!==w||height!==h) {
      width=w
      height=h
      renderer.setSize(w,h,false)
      composer.setSize(w,h)
      ao.setSize(Math.ceil(w/3),Math.ceil(h/3))
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      csm.updateFrustums()
    }
    sky.position.copy(camera.position)
    camera.updateMatrixWorld()
    if(time-lastShadow>=49) {
      lastShadow=time
      csm.update()
      renderer.shadowMap.needsUpdate=true
    }
    composer.render()
    return true
  }

  async function warm(pose:(mode:number)=>void) {
    warming=true
    try {
      // A flat radiance field in the same CubeUV layout as the 1024px panorama.
      placeholder=new T.WebGLRenderTarget(environmentSize.width,environmentSize.height,{
        type:T.HalfFloatType,colorSpace:T.LinearSRGBColorSpace,depthBuffer:false,
      })
      placeholder.texture.mapping=T.CubeUVReflectionMapping
      const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
      renderer.setRenderTarget(placeholder)
      renderer.setClearColor(new T.Color().setScalar(.35),1)
      renderer.clear()
      renderer.setClearColor(clear,alpha)
      renderer.setRenderTarget(null)
      scene.environment=placeholder.texture
      const templates=new T.Group()
      templates.visible=false
      scene.add(templates)
      // These materials also appear in chunks streamed after departure.
      const box=new T.BoxGeometry()
      for(const material of materials.values()) templates.add(new T.InstancedMesh(box,material,1))
      const terrain=box.clone()
      terrain.setAttribute('color',new T.BufferAttribute(new Float32Array(terrain.attributes.position.count*3),3))
      templates.add(new T.Mesh(terrain,world.showValley.material))

      function compile() {
        renderer.setRenderTarget(composer.readBuffer)
        const compiled=renderer.compileAsync(scene,camera)
        renderer.setRenderTarget(null)
        return compiled
      }
      const base=compile()
      const post=warmPost()
      const shadows=warmShadows()
      const lighting=assets.environment.then(texture=>{
        if(!texture||closed) return
        environment=texture
        scene.background=texture
        scene.backgroundBlurriness=.001
        scene.backgroundIntensity=coast?.48:.76
        sky.visible=false
        performance.mark('locopilot:environment-ready')
      })
      try {
        await assets.ready
        if(closed) return
        world.prepare()
        performance.mark('locopilot:stock-prepared')
        await warmShadows()
        for(const mode of [0,1,2,3,4,5,6,7]) {
          pose(mode)
          assets.update()
          await compile()
          if(closed) return
        }
      } finally {
        await Promise.all([base,lighting,post,shadows])
      }
      performance.mark('locopilot:shaders-ready')
    } finally {
      warming=false
      if(closed) release()
    }
  }

  function useEnvironment() {
    if(environment) scene.environment=environment
  }

  function release() {
    for(const pass of composer.passes) pass.dispose()
    ao.ssaoMaterial.dispose()
    ao.noiseTexture.dispose()
    for(const material of depthPrograms.values()) material.dispose()
    assets.dispose()
    composer.dispose()
    csm.dispose()
    placeholder?.dispose()
    disposeScene(scene)
    renderer.dispose()
  }

  function dispose() {
    closed=true
    world.showValley.dispose()
    assets.close()
    if(!warming) release()
  }
  return {draw,dispose,warm,useEnvironment}
}
