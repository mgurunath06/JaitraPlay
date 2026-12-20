import { useEffect, useRef } from 'react'
import * as T from 'three'
import { goodsRoutes, modular, guideways, yardRoutes as routes, type Coach, type Config } from './data'
import { Train } from './physics'
import { fleet } from './stock'
import { grain } from './scene'
import { disposeScene } from './render'
import { cue } from './sound'

function depot(train:Train,shed:boolean) {
  const scene=new T.Scene(),table=new T.Group()
  scene.add(table)
  scene.background=new T.Color(shed?0x455364:0xabcadb)
  scene.fog=new T.FogExp2(scene.background,shed?.014:.001)
  const sun=new T.DirectionalLight(0xffedca,3.4)
  sun.position.set(-12,24,-8)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,1024)
  Object.assign(sun.shadow.camera,{left:-42,right:42,top:42,bottom:-42,far:100})
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun,new T.HemisphereLight(0xe3f4ff,0xb8a894,2))
  const stock=fleet(scene,train,grain(52))
  const cube=new T.BoxGeometry()
  function block(parent:T.Object3D,color:number,x:number,y:number,z:number,w:number,h:number,d:number) {
    const m=new T.Mesh(cube,new T.MeshStandardMaterial({color}))
    m.scale.set(w,h,d)
    m.position.set(x,y,z)
    m.receiveShadow=true
    parent.add(m)
  }
  const length=train.cars.length*23.54
  block(scene,0x737776,0,-.55,0,120,.48,length+200)
  if(shed) {
    const disc=new T.Mesh(new T.CylinderGeometry(12.6,12.6,.32,96),new T.MeshStandardMaterial({color:0x373f47}))
    disc.position.y=-.22
    disc.receiveShadow=true
    table.add(disc)
    for(let i=0;i<48;i++) {
      const a=i*Math.PI/24
      block(table,0xffb92f,12.27*Math.cos(a),-.05,12.27*Math.sin(a),.5,.04,1.05)
      table.children.at(-1)!.rotation.y=-a
    }
    for(const side of [-1,1]) {
      block(scene,0x577080,16,5,0,.4,12,42)
      block(scene,0x577080,0,5,side*19,34,12,.4)
      block(scene,0xddefff,15.7,6,side*9,.1,3,18)
      block(scene,0xd49027,0,8,side*10,32,.68,.54)
    }
    for(let i=-18;i<=18;i+=3) block(scene,0x273746,15.4,5,i,.48,12,.48)
    block(scene,0x253241,0,11,0,33,.4,40)
  }
  for(const x of shed?[0]:[-7,0,7,14]) {
    const span=shed?24:length+90
    if(train.config.engine==='L0') {
      block(table,0xaabac7,x,-.22,0,4.4,.4,span)
      for(const side of [-1,1]) block(table,0x566d85,x+side*2,.4,0,.22,.8,span)
      continue
    }
    const sleepers=new T.InstancedMesh(cube,new T.MeshStandardMaterial({color:0x574c43}),Math.floor(span/.64))
    for(let j=0;j<sleepers.count;j++) sleepers.setMatrixAt(j,new T.Matrix4().makeScale(2.8,.18,.25).setPosition(x,-.1,j*.64-span/2))
    table.add(sleepers)
    for(const side of [-1,1]) block(table,0xabb2b5,x+side*(train.config.engine==='E5'?.755:.875),.056,0,.076,.115,span)
  }
  function pose(t:number,aspect:number,spin:boolean,join:boolean) {
    const angle=spin?2*Math.PI*t:0
    table.rotation.y=angle
    stock.reset()
    const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),angle)
    const n=shed?1:train.cars.length
    for(let i=0;i<n;i++) {
      const gap=join&&i>=n-2?8*(1-t)**2:0
      stock.car(i,new T.Vector3(0,0,(i-(n-1)/2)*23.54+gap),q,shed||n<6?0:n<14?1:2)
    }
    const camera=new T.PerspectiveCamera(shed?32:24,aspect,.1,Math.max(1200,length*4))
    const distance=shed?Math.max(16,45/aspect):Math.max(28,length*2.55/aspect)
    camera.position.set(-distance,distance*.24+3,shed?-distance*.65:-distance*.08)
    camera.lookAt(0,2,0)
    return camera
  }
  return {scene,pose}
}

export function Depot({engine,goods=false,cars,second,middle,turn=0,complete=false}:{goods?:boolean,complete?:boolean,engine:Config['engine'],cars?:Coach[],second?:Config["second"],middle?:number,turn?:number}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const renderer=useRef<T.WebGLRenderer|null>(null)
  const previous=useRef({turn,count:cars?.length,engine})
  useEffect(()=>{
    if(!window.WebGL2RenderingContext||!canvas.current?.getContext('webgl2',{antialias:true})) return
    const r=new T.WebGLRenderer({canvas:canvas.current,antialias:true})
    renderer.current=r
    r.shadowMap.enabled=true
    r.toneMapping=T.ACESFilmicToneMapping
    return ()=>{r.dispose();renderer.current=null}
  },[])
  useEffect(()=>{
    const r=renderer.current
    if(!r) return
    const train=new Train({engine,second,middle,coaches:complete&&cars?cars:cars&&!modular(engine)?[...cars,'slr']:[],route:goods?goodsRoutes.western:engine==='L0'?guideways.pamban:engine==='E5'?routes.hsr:routes.plains})
    const {scene,pose}=depot(train,!cars)
    const prev=previous.current
    const join=!!cars&&!train.engine.cars&&prev.engine===engine&&cars.length===(prev.count??0)+1
    const spin=turn!==prev.turn
    previous.current={turn,count:cars?.length,engine}
    const animate=(spin||join)&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start=performance.now()
    let id=0,clunk=join
    function paint() {
      const el=r!.domElement,w=el.clientWidth,h=el.clientHeight
      if(!w||!h) return
      if(el.width!==w||el.height!==h) r!.setSize(w,h,false)
      const t=animate?Math.min(1,(performance.now()-start)/(spin?1350:550)):1
      r!.render(scene,pose(t*t*(3-2*t),w/h,spin,join))
      if(t<1) id=requestAnimationFrame(paint)
      else if(clunk) {cue('clunk');clunk=false}
    }
    const observer=new ResizeObserver(()=>{cancelAnimationFrame(id);paint()})
    observer.observe(r.domElement)
    paint()
    return ()=>{observer.disconnect();cancelAnimationFrame(id);disposeScene(scene)}
  },[goods,engine,cars,turn,second,middle,complete])
  return <canvas ref={canvas} className={cars?'lp-lines':'lp-stage'} aria-hidden="true"/>
}
