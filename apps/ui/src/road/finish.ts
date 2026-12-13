import * as T from "three";

// Linear radiance, including a bright sun and a wide horizon strip for paint reflections.
export function finish(renderer: T.WebGLRenderer, scene: T.Scene, eye: T.Camera) {
  const data = new Float32Array(256 * 128 * 4);
  for (let i = 0; i < 256 * 128; i++) {
    const h = (i >> 8) / 128,
      sun = 16 * Math.exp(-(((i % 256) - 75) ** 2 + (h * 128 - 87) ** 2) / 12);
    const rim = 1.8 * Math.exp(-((h - 0.5) ** 2) * 300);
    data.set([0.14 + rim + sun, 0.24 + rim + h * 0.32 + sun, 0.18 + h * h + rim + sun * 0.8, 1], i * 4);
  }
  const sky = new T.DataTexture(data, 256, 128, T.RGBAFormat, T.FloatType);
  sky.mapping = T.EquirectangularReflectionMapping;
  sky.needsUpdate = true;
  scene.environment = sky;
  scene.environmentIntensity = 0.46;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const buffer = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const material = new T.ShaderMaterial({
    uniforms: {
      frame: { value: buffer.texture },
      depthMap: { value: buffer.depthTexture },
      blur: { value: 0 },
    },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 v;
 uniform sampler2D frame,depthMap;
 uniform float blur;
 float depthAt(vec2 p){return .1/(1.0004-texture2D(depthMap,p).r);}
 void main(){
   vec2 ray=v-.5;
   float radius=dot(ray,ray);
   vec3 col=texture2D(frame,v).rgb, bloom=vec3(0.);
   float z=depthAt(v),ao=0.;
   for(int i=0;i<8;i++){
     float f=float(i),a=f*2.4;
     vec2 stepUV=vec2(cos(a)*.56,sin(a))*(.002+f*.0013);
     float delta=z-depthAt(v+stepUV);
     ao+=smoothstep(.04,.24,delta)*(1.-smoothstep(.35,1.6,delta));
     bloom+=max(texture2D(frame,v+stepUV).rgb-1.1,0.);
     col+=texture2D(frame,v-ray*radius*blur*f*.009).rgb;
   }
   gl_FragColor=vec4((col/9.*(1.-ao*.022)+bloom*.038)*(1.-radius*.46),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new T.Camera();
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  return {
    draw(quality: number, blur: number) {
      if (!hdr || quality < 0.76) {
        renderer.render(scene, eye);
        return;
      }
      buffer.setSize(renderer.domElement.width, renderer.domElement.height);
      material.uniforms.blur.value = blur;
      renderer.setRenderTarget(buffer);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
    dispose() {
      buffer.dispose();
      quad.geometry.dispose();
      material.dispose();
      sky.dispose();
    },
  };
}
