// @vitest-environment node
import { expect, it } from 'vitest'
import * as T from 'three'
import { prototypeFor, fleet } from './stock'
import { Train } from './physics'
import { routes } from './data'

it('reduces geometry at both distance transitions',()=>{
  for(const kind of ['chair','sleeper','general','slr','cab','VB','VBS','BOXN','brakeVan','Steam',
    'L0','L0cab','truck','truck3','truckFreight','WDP4D','WAP7','WAG9']) {
    const counts=[0,1,2].map(level=>prototypeFor(kind,level).reduce((sum,g)=>{
      if(!g) return sum
      g.computeBoundingSphere()
      expect(Number.isFinite(g.boundingSphere?.radius),kind).toBe(true)
      return sum+g.attributes.position.count
    },0))
    expect(counts[0],kind).toBeGreaterThan(counts[1])
    expect(counts[1],kind).toBeGreaterThan(counts[2])
  }
})

it('retains close detail after the distant models load',()=>{
  const scene=new T.Scene()
  const stock=fleet(scene,new Train({engine:'WAP7',route:routes.plains,coaches:['chair','slr']}),new T.Texture())
  stock.car(1,new T.Vector3(),new T.Quaternion(),0)
  const old=new T.Group()
  const mesh=new T.Mesh(new T.BoxGeometry())
  mesh.name='chair0Body'
  old.add(mesh)
  stock.install(old)
  expect(scene.children.some(o=>o instanceof T.Mesh&&o.geometry===mesh.geometry)).toBe(false)
})
