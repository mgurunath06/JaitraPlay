// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'

const libs=dirname(createRequire(import.meta.url).resolve('three/examples/jsm/libs/basis/basis_transcoder.js'))
const read=(file:string)=>readFileSync(resolve(import.meta.dirname,'../../public/locopilot',file))

// Exercise the same WASM codecs as the worker loaders, without a WebGL context.
async function codec(path:string,name:string) {
  const js=readFileSync(resolve(libs,path+'.js'),'utf8')
  const factory=new Function('require','__dirname',js+'\nreturn '+name)(createRequire(import.meta.url),libs)
  const wasmBinary=readFileSync(resolve(libs,path.replace('draco_wasm_wrapper','draco_decoder')+'.wasm'))
  return factory({wasmBinary})
}

test('all GLB primitives decode and the entire fleet has three LODs',async()=>{
  const api=await codec('../draco/gltf/draco_wasm_wrapper','DracoDecoderModule')
  const decoder=new api.Decoder()
  for(const file of ['fleet','tree_small_02','wild_rooibos_bush']) {
    const data=read(file+'.glb')
    expect(data.toString('ascii',0,4)).toBe('glTF')
    const end=20+data.readUInt32LE(12)
    const model=JSON.parse(data.toString('utf8',20,end))
    expect(model.meshes.length).toBeGreaterThan(0)
    for(const mesh of model.meshes) for(const part of mesh.primitives) {
      const ext=part.extensions.KHR_draco_mesh_compression
      const view=model.bufferViews[ext.bufferView]
      const start=end+8+(view.byteOffset??0)
      const buffer=new api.DecoderBuffer()
      buffer.Init(new Int8Array(data.buffer,data.byteOffset+start,view.byteLength),view.byteLength)
      const decoded=new api.Mesh()
      expect(decoder.DecodeBufferToMesh(buffer,decoded).ok()).toBeTruthy()
      expect(decoded.num_faces()*3).toBe(model.accessors[part.indices].count)
      expect(decoded.num_points()).toBeGreaterThan(0)
      api.destroy(decoded)
      api.destroy(buffer)
    }
    if(file==='fleet') for(const kind of ['WAP7','WDP4D','WAG9','VB','cab','chair','slr','truck','truck3']) {
      const counts=[0,1,2].map(level=>{
        const node=model.nodes.find((n:{name:string})=>n.name===kind+level+'Body')
        const part=model.meshes[node.mesh].primitives[0]
        expect(part.attributes.COLOR_0).toBeDefined()
        return model.accessors[part.indices].count
      })
      expect(counts[0]).toBeGreaterThan(counts[1])
      expect(counts[1]).toBeGreaterThan(counts[2])
    }
  }
  api.destroy(decoder)
})

test('KTX2 grime transcodes through the smallest mip',async()=>{
  const basis=await codec('basis_transcoder','BASIS')
  basis.initializeBasis()
  const file=new basis.KTX2File(new Uint8Array(read('grime.ktx2')))
  expect(file.startTranscoding()).toBeTruthy()
  expect(file.getLevels()).toBe(11)
  for(let level=0;level<file.getLevels();level++) {
    const rgba=13
    const pixels=new Uint8Array(file.getImageTranscodedSizeInBytes(level,0,0,rgba))
    expect(file.transcodeImage(pixels,level,0,0,rgba,0,-1,-1)).toBeTruthy()
  }
  file.close()
  file.delete()
})
