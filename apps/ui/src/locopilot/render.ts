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
import { effectOrder, effects, feel } from './feel'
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
  private clean=0
  private patience=10
  private dropped=0
  effects=effects()
  constructor(public level=0) {}
  sample(time:number) {
    if(!this.frames) this.start=time
    else if(time-this.previous>19) this.slow++
    this.previous=time
    if(++this.frames===46) {
      const ms=(time-this.start)/45
      const late=ms>17.8||this.slow>=2
      this.clean=late?0:this.clean+1
      // At the lowest resolution, shed one effect per slow window and retry after a calm spell.
      if(late&&this.level===2&&this.dropped<effectOrder.length) this.effects=effects(++this.dropped)
      else if(this.clean>=this.patience&&this.dropped) {
        this.effects=effects(--this.dropped)
        this.patience=Math.min(80,this.patience*2)
        this.clean=0
      }
      if(late) this.level=Math.min(2,this.level+1)
      else if(ms<13&&!this.slow) this.level=Math.max(0,this.level-1)
      this.frames=0
      this.slow=0
    }
    return this.level
  }
}

const heightFog=`
#ifdef USE_FOG
  vFogDepth=-mvPosition.z*clamp(exp(-.018*(vec4(mvPosition.xyz,0.)*viewMatrix).y),.3,1.5);
#endif
`

// Smear only what lies flat beside the rails. The train and the far view stay sharp.
const blurShader=`
uniform sampler2D tDepth;
uniform mat4 toWorld,toPrevious;
uniform vec3 railPoint,railUp,railRight,eye;
uniform float shutter;
vec4 place(vec2 uv){
  vec4 p=toWorld*vec4(vec3(uv,texture2D(tDepth,uv).r)*2.-1.,1.);
  return vec4(p.xyz/p.w,1.);
}
float flatGround(vec3 p){
  vec3 d=p-railPoint;
  float height=dot(d,railUp);
  return (1.-smoothstep(.3,.6,height))*smoothstep(-2.6,-1.6,height)*
    (1.-smoothstep(9.,16.,abs(dot(d,railRight))))*(1.-smoothstep(32.,60.,distance(p,eye)));
}
vec4 groundBlur(){
  vec4 sharp=texture2D(tDiffuse,vUv);
  if(shutter<=0.) return sharp;
  vec4 p=place(vUv);
  float amount=flatGround(p.xyz);
  if(amount<.02) return sharp;
  vec4 before=toPrevious*p;
  if(before.w<=0.) return sharp;
  vec2 smear=(vUv-(before.xy/before.w*.5+.5))*shutter*amount;
  smear*=min(1.,.045/max(length(smear),1.e-5));
  vec4 sum=sharp;
  float total=1.;
  for(int i=0;i<6;i++){
    vec2 uv=clamp(vUv+smear*((float(i)+.5)/6.-.5)*2.,0.,1.);
    float w=step(.02,flatGround(place(uv).xyz));
    sum+=texture2D(tDiffuse,uv)*w;
    total+=w;
  }
  return sum/total;
}
`

export function pipeline(renderer:T.WebGLRenderer,world:ReturnType<typeof buildScene>,files?:ReturnType<typeof sceneryFiles>) {
  const {scene,camera,materials,mood,ground}=world
  // Height fog: thick in hollows, thin above. Only programs built while driving use it.
  const plainFog=T.ShaderChunk.fog_vertex
  T.ShaderChunk.fog_vertex=heightFog
  // Link status is polled during warm-up. Keep synchronous shader logs in development.
  renderer.debug.checkShaderErrors=import.meta.env.DEV
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  const csm=new CSM({camera,parent:scene,cascades:2,maxFar:180,shadowMapSize:512,
    lightDirection:new T.Vector3(-48,-75,32).normalize(),lightIntensity:mood.sun})
  for(const light of csm.lights) {
    light.color.setHex(0xffedcc)
    light.shadow.normalBias=.028
  }
  world.onPaint(material=>csm.setupMaterial(material))
  for(const material of [...world.stock.materials,world.life.material]) csm.setupMaterial(material)

  const sky=new Sky()
  sky.scale.setScalar(3200)
  sky.material.uniforms.sunPosition.value.set(48,75,-32)
  sky.material.uniforms.turbidity.value=6
  scene.add(sky)
  scene.environmentIntensity=mood.env

  const composer=new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene,camera))
  const ao=new SSAOPass(scene,camera,512,512,12)
  ao.kernelRadius=6
  ao.minDistance=.0001
  ao.maxDistance=.003
  composer.addPass(ao)
  // Keep the sky overlay and light beam out of the normal and depth buffers.
  const masks=ao as unknown as {_overrideVisibility:()=>void,_visibilityCache:T.Object3D[]}
  const hideLines=masks._overrideVisibility.bind(ao)
  masks._overrideVisibility=()=>{
    hideLines()
    for(const object of world.overlays) if(object.visible) {
      object.visible=false
      masks._visibilityCache.push(object)
    }
  }
  const smaa=new SMAAPass() as SMAAPass&{
    _materialEdges:T.ShaderMaterial,_materialWeights:T.ShaderMaterial,_materialBlend:T.ShaderMaterial
  }
  composer.addPass(smaa)
  const blur={tDepth:{value:ao.normalRenderTarget.depthTexture},toWorld:{value:new T.Matrix4()},
    toPrevious:{value:new T.Matrix4()},railPoint:{value:ground.point},railUp:{value:ground.up},
    railRight:{value:ground.right},eye:{value:new T.Vector3()},shutter:{value:0}}
  const viewProjection=new T.Matrix4(),lastViewProjection=new T.Matrix4(),lastEye=new T.Vector3()
  let cut=-1,lastFov=camera.fov
  function trackMotion(time:number) {
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const step=lastEye.distanceTo(camera.position)
    const steady=cut===ground.cut&&step<6&&time>0
    blur.shutter.value=steady?.55*T.MathUtils.smoothstep(ground.kmh,feel.blurFrom,feel.blurFrom+50):0
    blur.toWorld.value.copy(viewProjection).invert()
    blur.toPrevious.value.copy(lastViewProjection)
    blur.eye.value.copy(camera.position)
    lastViewProjection.copy(viewProjection)
    lastEye.copy(camera.position)
    cut=ground.cut
  }
  const output=new ShaderPass(new T.RawShaderMaterial({
    ...OutputShader,
    uniforms:{...T.UniformsUtils.clone(OutputShader.uniforms),...blur},
    fragmentShader:OutputShader.fragmentShader
      .replace('void main() {',blurShader+'void main() {')
      .replace('texture2D( tDiffuse, vUv )','groundBlur()'),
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
    trackMotion(time)
    if(Math.abs(camera.fov-lastFov)>.5) {
      lastFov=camera.fov
      csm.updateFrustums()
    }
    for(const light of csm.lights) {
      light.color.copy(mood.color)
      light.intensity=mood.sun
    }
    scene.environmentIntensity=mood.env
    scene.backgroundIntensity=mood.sky
    if(time-lastShadow>=49) {
      lastShadow=time
      csm.lightDirection.copy(mood.direction)
      csm.update()
      renderer.shadowMap.needsUpdate=true
    }
    // compileAsync links programs but doesn't upload geometry. Admit empty
    // fleet batches on the first draw so later LOD switches reuse GPU buffers.
    if(!fleetUploaded) {
      scene.traverse(object=>{
        if(object instanceof T.InstancedMesh&&!object.count&&!object.frustumCulled) object.visible=true
      })
      fleetUploaded=true
    }
    composer.render()
    return true
  }

  let fleetUploaded=false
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
        sky.visible=false
        performance.mark('locopilot:environment-ready')
      })
      try {
        await assets.ready
        if(closed) return
        world.prepare()
        performance.mark('locopilot:stock-prepared')
        // Posing creates streamed chunks and plant batches. Three compiles even
        // invisible children, so one traversal covers all eight views.
        for(let mode=0;mode<8;mode++) {
          pose(mode)
          assets.update()
        }
        await Promise.all([compile(),warmShadows()])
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
    if(T.ShaderChunk.fog_vertex===heightFog) T.ShaderChunk.fog_vertex=plainFog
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
  // Prepare vegetation and culling bounds in the same idle slot as the terrain.
  function preloadChunk(base:number) {
    const group=world.preloadChunk(base)
    if(group) assets.update(group)
  }
  return {draw,dispose,warm,useEnvironment,preloadChunk}
}
