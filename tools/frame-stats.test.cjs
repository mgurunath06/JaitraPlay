const test = require('node:test')
const assert = require('node:assert/strict')
const {sample,median} = require('./frame-stats.cjs')

test('worst one percent rounds up, with overlapping work clipped to frame',()=>{
  const times = Array.from({length:100},(_,i)=>i*16).concat(1604,1644)
  const run = sample(times,[[1583,'GC',4],[1604,'audio',0],[1644,'React',0]])
  assert.equal(run.avg,101000/1644)
  assert.equal(run.low,1000/30)
  assert.deepEqual(run.long.map(f=>f.ran),[{GC:{calls:1,ms:3}},{audio:{calls:1,ms:0}}])
})
test('independent medians require all repeats',()=>{
  assert.throws(()=>median([]))
  assert.deepEqual(median([{avg:59,low:9},{avg:60,low:52},{avg:57,low:54}]),{avg:59,low:52})
})

test('probe records a complete 20 s window and resets between runs',async()=>{
  const vm = require('node:vm')
  const fs = require('node:fs')
  let now = 0, next
  const window = {}
  class GL {
    compileShader() { now++ }
    texImage2D() { now++ }
  }
  class Audio { start() { now++ } }
  vm.runInNewContext(fs.readFileSync(require.resolve('./frame-probe.js'),'utf8'),{
    window, localStorage:{setItem(){}}, WebGL2RenderingContext:GL,
    AudioScheduledSourceNode:Audio, HTMLMediaElement:class {}, AudioParam:class {},
    performance:{now:()=>now,mark(){},getEntriesByName:()=>[{startTime:0}]},
    requestAnimationFrame:cb=>{next=cb}
  })
  for (let i=0;i<2;i++) {
    const pending = window.measureFrames()
    now = 0
    next(now)
    new GL().compileShader()
    new GL().texImage2D()
    new Audio().start()
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot()
    for(now=20;now<=20000;now+=20) next(now)
    const {times,events} = await pending
    assert.equal(times.length,1001)
    assert.equal(events.length,4)
    assert.deepEqual(Object.keys(sample(times,events).long[0].ran),['shader','texture','audio','React commit'])
  }
})
