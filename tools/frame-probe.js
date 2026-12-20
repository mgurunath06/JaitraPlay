// Injected only by frame-batch. Record API submission time, not GPU completion.
(() => {
  localStorage.setItem('jaitra.setup.v1',JSON.stringify({volumeCap:0}))
  localStorage.setItem('locopilot.sky',JSON.stringify({time:'day',weather:'clear'}))
  let seed = 12345
  Math.random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296
  let events
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber:true, inject:()=>1,
    onCommitFiberRoot:()=>events?.push([performance.now(),'React commit',0]),
    onCommitFiberUnmount:()=>{}
  }
  function wrap(proto, names, label) {
    for (const name of names) {
      const original = proto[name]
      if (!original) continue
      proto[name] = function(...args) {
        if (!events) return original.apply(this,args)
        const start = performance.now()
        try { return original.apply(this,args) }
        finally { events.push([start,label,performance.now()-start]) }
      }
    }
  }
  wrap(WebGL2RenderingContext.prototype,['compileShader','linkProgram'],'shader')
  wrap(WebGL2RenderingContext.prototype,['texImage2D','texSubImage2D','texImage3D','texSubImage3D',
    'compressedTexImage2D','compressedTexSubImage2D'],'texture')
  wrap(AudioScheduledSourceNode.prototype,['start'],'audio')
  wrap(HTMLMediaElement.prototype,['play'],'audio')
  wrap(AudioParam.prototype,['setValueAtTime','linearRampToValueAtTime','exponentialRampToValueAtTime'],'audio')
  window.measureFrames = () => new Promise(resolve=>{
    const times = []
    events = []
    function frame(t) {
      if (!times.length) performance.mark('perf01-start')
      times.push(t)
      if (t-times[0]<20000) return requestAnimationFrame(frame)
      resolve({times,events,origin:performance.getEntriesByName('perf01-start').at(-1).startTime})
      events = undefined
    }
    requestAnimationFrame(frame)
  })
})()
