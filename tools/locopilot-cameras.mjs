// Run from the checkout with node tools/locopilot-cameras.mjs.
import { createServer } from 'vite'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const server=await createServer({configFile:false,optimizeDeps:{include:['three']},server:{host:'127.0.0.1'}})
server.middlewares.use('/check',(_,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end(`<body>Waiting<script type="module">
  import * as T from '/node_modules/three/build/three.module.js'
  import {yardRoutes} from '/apps/ui/src/locopilot/data.ts'
  import {Run,initialInput} from '/apps/ui/src/locopilot/run.ts'
  import {buildScene} from '/apps/ui/src/locopilot/scene.ts'
  import {disposeScene} from '/apps/ui/src/locopilot/render.ts'
  try {
    const renderer=new T.WebGLRenderer()
    renderer.setSize(240,135)
    const gl=renderer.getContext()
    let count=0
    for(const [place,route] of Object.entries(yardRoutes)) {
      const engine=place==='hsr'?'E5':place==='desert'?'WDP4D':'WAP7'
      const run=new Run({engine,route,middle:6,coaches:engine==='E5'?[]:['chair','slr']})
      const frame=run.frame()
      frame.x=frame.x.map(x=>x+1200)
      const {scene,camera,update}=buildScene(run.train)
      camera.aspect=16/9
      camera.updateProjectionMatrix()
      const shots=new Set()
      for(const mode of [0,1,3,4,5,6,7,2]) {
        for(let i=0;i<(mode===2?5:1);i++) {
          const input={...initialInput,camera:mode}
          update(frame,frame,1,input,0,0)
          update(frame,frame,1,input,2+i*9,0)
          const key=camera.position.toArray().join()
          if(mode!==2) shots.add(key)
          else if(!shots.has(key)) throw Error('Movie cut '+i)
          renderer.render(scene,camera)
          if(!camera.matrixWorld.elements.every(Number.isFinite)||!renderer.info.render.triangles||gl.getError()||gl.isContextLost())
            throw Error(place+' camera '+mode)
          count++
        }
      }
      if(shots.size!==7) throw Error(place+' duplicate shots')
      disposeScene(scene)
    }
    renderer.dispose()
    document.body.textContent='PASS '+count+' renders'
  } catch(e) { document.body.textContent='FAIL '+e.stack }
  </script></body>`)
})
await server.listen()
try {
  const edge=spawn(process.env['ProgramFiles(x86)']+'\\Microsoft\\Edge\\Application\\msedge.exe',
    ['--headless','--no-first-run','--disable-extensions','--use-angle=swiftshader','--in-process-gpu','--enable-unsafe-swiftshader',
     '--user-data-dir='+resolve('.tools/lp09-browser'),'--dump-dom',server.resolvedUrls.local[0]+'check'],
    {windowsHide:true,stdio:['ignore','pipe','inherit'],timeout:180000})
  let html=''
  for await(const chunk of edge.stdout) html+=chunk
  console.log(html.slice(0,500))
  if(!html.includes('<body>PASS ')) process.exitCode=1
} finally { await server.close() }
