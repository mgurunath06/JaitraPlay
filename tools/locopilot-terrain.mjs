import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { BufferGeometry, Float32BufferAttribute } from 'three'

const source = JSON.parse(readFileSync(new URL('../apps/ui/src/locopilot/terrain.json', import.meta.url)))
const side = 17
const vertices = side ** 2
const indices = []
for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
  const a = z * side + x
  indices.push(a, a + 1, a + side + 1, a, a + side + 1, a + side)
}

for (const [station, rows] of Object.entries(source)) {
  const columns = (rows[0].length / 2 - 1) / 16
  const height = Math.ceil((rows.length - 1) / 16)
  if (!Number.isInteger(columns)) throw Error('Incomplete terrain tile column at ' + station)
  // Header: tile columns and sample intervals. Per vertex: height, sRGB, signed unit normal.
  const output = Buffer.alloc(4 + columns * height * vertices * 8)
  output.writeUInt16LE(columns)
  output.writeUInt16LE(rows.length-1, 2)
  let offset = 4
  for (let j = 0; j < height; j++) for (let i = 0; i < columns; i++) {
    const positions = []
    const last = Math.min(16,rows.length-1-j*16)
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      const row = Math.min(z,last)
      positions.push(x * 50 - 400, rows[j * 16 + row][2 * (i * 16 + x)], 400 - row * 50)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const normals = geometry.attributes.normal.array
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      const row = rows[j * 16 + Math.min(z,last)], k = 2 * (i * 16 + x), n = 3 * (z * side + x)
      output.writeInt16LE(row[k], offset)
      output.writeUIntBE(row[k + 1], offset + 2, 3)
      for (let axis = 0; axis < 3; axis++) output.writeInt8(Math.round(normals[n + axis] * 127), offset + 5 + axis)
      offset += 8
    }
  }
  writeFileSync(new URL('../apps/ui/public/locopilot/terrain-' + station.toLowerCase().replaceAll(' ', '-') + '.bin', import.meta.url), output)
}

// The train shader samples only the green channel of the KTX2 roughness map.
// Ship that channel and its existing mip chain so Electron never runs Basis on startup.
const require = createRequire(import.meta.url)
const basisPath = require.resolve('three/examples/jsm/libs/basis/basis_transcoder.js')
const wasmBinary = readFileSync(resolve(dirname(basisPath), 'basis_transcoder.wasm'))
const js = readFileSync(basisPath, 'utf8')
const basis = await new Function('require', '__dirname', js + '\nreturn BASIS')(require, dirname(basisPath))({wasmBinary})
basis.initializeBasis()
const assets = new URL('../apps/ui/public/locopilot/', import.meta.url)
const file = new basis.KTX2File(new Uint8Array(readFileSync(new URL('grime.ktx2', assets))))
try {
  if (!file.startTranscoding()) throw Error('Could not decode locomotive roughness')
  const header = Buffer.alloc(4)
  header.writeUInt16LE(file.getWidth())
  header.writeUInt16LE(file.getHeight(), 2)
  const mips = [header]
  const rgba = 13
  for (let level = 0; level < file.getLevels(); level++) {
    const pixels = new Uint8Array(file.getImageTranscodedSizeInBytes(level, 0, 0, rgba))
    if (!file.transcodeImage(pixels, level, 0, 0, rgba, 0, -1, -1)) throw Error('Invalid locomotive roughness mip')
    mips.push(Buffer.from(pixels.filter((_, index) => index % 4 === 1)))
  }
  writeFileSync(new URL('grime-r8.bin', assets), Buffer.concat(mips))
} finally {
  file.close()
  file.delete()
}
