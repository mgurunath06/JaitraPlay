import { writeFileSync } from 'node:fs'
import { prototypeFor } from '../../apps/ui/src/locopilot/stock.ts'

// Node 26, from repo root. Share the runtime fallback's dimensions and paint.
const models = {}
for (const kind of ['WAP7','WDP4D','WAG9','cab','VB','chair','slr','truck','truck3']) {
  for (let level=0;level<3;level++) {
    models[kind+level]=prototypeFor(kind,level).map(mesh=>mesh &&
      Object.fromEntries(['position','color','uv'].map(k=>[k,Array.from(mesh.attributes[k].array)])))
  }
}
writeFileSync('.tools/stock.json',JSON.stringify(models))
