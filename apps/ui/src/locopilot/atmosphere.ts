import * as T from 'three'
import { hourAt, weatherAt, type Plan } from './weather'

// hour, sun strength, reflections, HDR sky, ambient, brightness, sky overlay, stars
const night=[.5,.1,.04,.22,.07,.95,1],dawn=[1.7,.4,.42,.85,.6,.6,0],day=[3.1,.64,.76,1.45,1,0,0],dusk=[1.6,.34,.36,.75,.5,.72,0]
const hours=[0,4.6,6.2,8,16.4,18.1,19.6,24]
const looks=[night,night,dawn,day,day,dusk,night,night]
const tint=(sun:number,zenith:number,horizon:number)=>[sun,zenith,horizon].map(c=>new T.Color(c))
const nightTint=tint(0x9db8ff,0x02050f,0x0a1428),dawnTint=tint(0xffb478,0x4f78b8,0xffa56c)
const dayTint=tint(0xffedcc,0x5f9bdc,0xc4e1ee),duskTint=tint(0xff9256,0x2b3470,0xff7440)
const tints=[nightTint,nightTint,dawnTint,dayTint,dayTint,duskTint,nightTint,nightTint]

export function atmosphere(scene:T.Scene,haze:number,density:number,ambient:T.HemisphereLight) {
  const mood={sun:3.1,env:.64,sky:.76,ambient:1.45,bright:1,overlay:0,stars:0,
    cloud:0,rain:0,fog:0,dark:0,direction:new T.Vector3(-48,-75,32).normalize(),color:new T.Color(0xffedcc)}
  const numbers=['sun','env','sky','ambient','bright','overlay','stars'] as const
  const base=new T.Color(haze),grey=new T.Color(0xaebbc2),mist=new T.Color(0xd3dcdf)
  const fog=scene.fog as T.FogExp2
  const uniforms={zenith:{value:new T.Color()},horizon:{value:new T.Color()},mist:{value:fog.color},
    sunColor:{value:mood.color},body:{value:new T.Vector3(0,1,0)},moon:{value:0},glow:{value:0},
    overlay:{value:0},cloud:{value:0},fogged:{value:0},stars:{value:0},bright:{value:1}}
  const dome=new T.Mesh(new T.IcosahedronGeometry(100,3),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.BackSide,toneMapped:false,fog:false,
    vertexShader:`varying vec3 vDir;
      void main(){
        vDir=position;
        gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);
        gl_Position.z=gl_Position.w*.999999;
      }`,
    fragmentShader:`varying vec3 vDir;
      uniform vec3 zenith,horizon,mist,sunColor,body;
      uniform float moon,glow,overlay,cloud,fogged,stars,bright;
      float hash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){
        vec3 d=normalize(vDir);
        float up=max(d.y,0.),near=max(dot(d,body),0.),open=(1.-cloud*.92)*(1.-fogged);
        vec3 c=mix(horizon,zenith,smoothstep(0.,.5,up));
        c+=sunColor*pow(near,8.)*glow*.5*open;
        float a=overlay;
        c=mix(c,vec3(.48,.53,.57)*bright*(.8+.3*up),cloud);
        a=max(a,cloud*.86);
        float haze=max(fogged*(1.-.35*smoothstep(.2,.9,up)),(1.-smoothstep(0.,.07,up))*max(overlay,cloud)*.8);
        c=mix(c,mist,haze);
        a=max(a,haze);
        vec3 cell=floor(d*130.);
        float star=step(.9965,hash(cell))*smoothstep(.75,.1,length(fract(d*130.)-.5));
        c+=star*stars*open*smoothstep(.02,.2,up)*.9;
        float disc=smoothstep(.99965,.9998,near)*max(moon,glow)*open;
        c=mix(c,mix(sunColor*4.,vec3(1.1,1.12,1.05),moon),disc);
        gl_FragColor=vec4(c,max(a,disc));
      }`,
  }))
  dome.frustumCulled=false
  dome.renderOrder=-5
  scene.add(dome)

  // Two-point instances. Wrapping keeps each drop fixed in the world as the camera passes it.
  const drops=1800,offsets=new Float32Array(drops*3)
  for(let i=0;i<offsets.length;i++) offsets[i]=Math.random()
  const streaks=new T.InstancedBufferGeometry()
  streaks.setAttribute('position',new T.BufferAttribute(new Float32Array([0,0,0,0,1,0]),3))
  streaks.setAttribute('offset',new T.InstancedBufferAttribute(offsets,3))
  streaks.instanceCount=drops
  const rainUniforms={sand:{value:false},snow:{value:false},time:{value:0},travel:{value:new T.Vector3()},strength:{value:0}}
  const rain=new T.LineSegments(streaks,new T.ShaderMaterial({
    uniforms:rainUniforms,transparent:true,depthWrite:false,toneMapped:false,fog:false,
    vertexShader:`attribute vec3 offset;
      uniform bool snow,sand;
      uniform float time;
      uniform vec3 travel;
      varying float fade;
      const vec3 box=vec3(38.,24.,38.);
      void main(){
        vec3 fall=sand?vec3(14.,-.5,1.):snow?vec3(.6,-1.6,.25):vec3(.8,-11.5,0.);
        vec3 p=mod(offset*box+fall*time-cameraPosition,box)-box*.5;
        if(snow) {
          p.x+=sin(time+offset.y*30.);
          p.y+=position.y*.078;
        } else p+=position.y*(fall-travel)*.032;
        fade=smoothstep(1.2,3.,length(p))*(.5+.5*position.y);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
      }`,
    fragmentShader:`uniform float strength; uniform bool sand;
      varying float fade;
      void main(){gl_FragColor=vec4(sand?vec3(.96,.69,.32):vec3(.74,.83,.9),strength*fade);}`,
  }))
  rain.frustumCulled=false
  rain.visible=false
  scene.add(rain)

  const length=46
  const beamStrength={value:0}
  const beam=new T.Mesh(new T.ConeGeometry(4.6,length,28,1,true).translate(0,-length/2,0).rotateX(Math.PI/2),
    new T.ShaderMaterial({uniforms:{strength:beamStrength},transparent:true,depthWrite:false,fog:false,
      toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending,
      vertexShader:`varying float along;
        varying vec3 n,eye;
        void main(){
          along=-position.z/46.;
          vec4 mv=modelViewMatrix*vec4(position,1.);
          n=normalMatrix*normal; eye=mv.xyz;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`uniform float strength; uniform bool sand;
        varying float along;
        varying vec3 n,eye;
        void main(){
          float edge=abs(dot(normalize(n),normalize(eye)));
          float v=strength*pow(1.-along,1.6)*smoothstep(0.,.5,edge)*smoothstep(1.,4.,-eye.z);
          gl_FragColor=vec4(vec3(1.,.93,.74)*v,1.);
        }`,
    }))
  beam.frustumCulled=false
  const previous=new T.Vector3()
  let last=-1

  function update(plan:Plan,seconds:number,time:number,eye:T.Vector3,light:boolean,cab:boolean,covered:boolean,quality:number) {
    weatherAt(plan,seconds,mood)
    const hour=hourAt(plan,seconds)
    let i=0
    while(hours[i+1]<hour) i++
    const linear=(hour-hours[i])/(hours[i+1]-hours[i]),t=linear*linear*(3-2*linear)
    numbers.forEach((name,j)=>{mood[name]=T.MathUtils.lerp(looks[i][j],looks[i+1][j],t)})
    mood.color.lerpColors(tints[i][0],tints[i+1][0],t)
    uniforms.zenith.value.lerpColors(tints[i][1],tints[i+1][1],t)
    uniforms.horizon.value.lerpColors(tints[i][2],tints[i+1][2],t)
    mood.dark=1-T.MathUtils.smoothstep(mood.bright,.15,.6)
    // Sun and moon trade places while the light is dimmed, so the shadows never jump.
    const moon=hour<5.3||hour>=18.9
    const angle=((moon?hour+12:hour)-6)/12*Math.PI
    uniforms.body.value.set(Math.cos(angle),Math.sin(angle),-.42).normalize()
    uniforms.moon.value=moon?mood.stars:0
    uniforms.glow.value=moon?0:mood.overlay
    mood.direction.set(-Math.cos(angle),-Math.max(.2,Math.sin(angle)),.42).normalize()
    const swap=Math.min(1,Math.abs(hour-5.3)/.3,Math.abs(hour-18.9)/.3)
    const cover=Math.max(mood.cloud*.72,mood.fog*.85)
    mood.sun*=swap*(1-cover)
    mood.env*=1-.3*mood.cloud
    mood.ambient*=1-.12*mood.cloud
    ambient.intensity=mood.ambient
    const bright=mood.bright
    fog.color.copy(base).multiplyScalar(bright).lerp(uniforms.horizon.value,mood.overlay*.8)
    fog.color.r=mix(fog.color.r,grey.r,mist.r)
    fog.color.g=mix(fog.color.g,grey.g,mist.g)
    fog.color.b=mix(fog.color.b,grey.b,mist.b)
    function mix(value:number,cloudy:number,foggy:number) {
      return T.MathUtils.lerp(T.MathUtils.lerp(value,cloudy*bright,mood.cloud*.7),foggy*bright*.82,mood.fog)
    }
    const sand=plan.steps[0].weather==='sandstorm'
    rainUniforms.sand.value=sand
    if(sand) fog.color.setHex(0xe2a254).multiplyScalar(.3+.7*bright)
    fog.density=density*(1+mood.rain*1.1)+mood.fog*.0068
    uniforms.overlay.value=mood.overlay
    uniforms.cloud.value=mood.cloud
    uniforms.fogged.value=mood.fog
    uniforms.stars.value=mood.stars
    uniforms.bright.value=bright

    const dt=time-last
    if(dt>0) rainUniforms.travel.value.subVectors(eye,previous).divideScalar(dt)
    if(dt<=0||dt>.2||rainUniforms.travel.value.length()>130) rainUniforms.travel.value.set(0,0,0)
    previous.copy(eye)
    last=time
    const snow=plan.steps[0].weather==='snow'
    rainUniforms.snow.value=snow
    rain.visible=(sand||mood.rain>.02)&&!covered
    rainUniforms.time.value=time%1000
    rainUniforms.strength.value=sand?.55:mood.rain*(snow?.95:.1+.42*bright)
    streaks.instanceCount=quality>=2?1200:drops
    beamStrength.value=light?(mood.dark*.1+mood.fog*.3+mood.rain*.1)*(cab?.35:1):0
    beam.visible=beamStrength.value>.004
  }
  return {mood,beam,overlays:[dome,beam] as T.Object3D[],update}
}
export type Atmosphere=ReturnType<typeof atmosphere>