// Run with electron tools/frame-batch.cjs <absolute path to verification index.html> [scene ...]
// Each run gets an isolated profile and writes raw samples under .tools.
const {app,BrowserWindow,powerMonitor,session} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {sample,median} = require('./frame-stats.cjs')
const dir = fs.mkdtempSync(path.resolve('.tools/perf01-'))
app.setPath('userData',dir)
const deadline = Date.now()+295000
let win
function exit(reason) {
  if (win && !win.isDestroyed()) win.destroy()
  fs.appendFileSync(path.join(dir,'batch.log'),reason+'\n')
  app.exit()
}
setTimeout(()=>exit('time limit'),deadline-Date.now())
const scenarios = {
  Island:null, Town:null,
  Maglev:{engine:'L0',place:'pamban',middle:5,cars:[]},
  Steam:{engine:'Steam',place:'plains',cars:Array(20).fill('coal')},
  Movie:{engine:'WAP7',place:'plains',cars:Array(12).fill('ac3')}
}

async function record(wc) {
  const trace = []
  const debug = wc.debugger
  let complete
  const finished = new Promise(resolve=>{complete=resolve})
  function collect(_,method,data) {
    if (method==='Tracing.dataCollected') {
      for (const e of data.value) {
        if (e.name==='perf01-start' || /^(MinorGC|MajorGC|V8\.GC.*)$/.test(e.name)) trace.push(e)
      }
    }
    if (method==='Tracing.tracingComplete') complete()
  }
  debug.on('message',collect)
  await debug.sendCommand('Tracing.start',{categories:'blink.user_timing,devtools.timeline,v8',transferMode:'ReportEvents'})
  const {times,events,origin} = await wc.executeJavaScript('measureFrames()')
  await debug.sendCommand('Tracing.end')
  await finished
  debug.off('message',collect)
  const mark = trace.find(e=>e.name==='perf01-start')
  if (mark) {
    for (const e of trace) {
      if (e.pid===mark.pid && e.tid===mark.tid && e.dur && e.name!=='perf01-start')
        events.push([origin+(e.ts-mark.ts)/1000,e.name,e.dur/1000])
    }
  }
  return {...sample(times,events),gcClockAligned:!!mark}
}

app.whenReady().then(async()=>{
  function guard() {
    if (powerMonitor.getSystemIdleTime()<=300) exit('input or insufficient idle time')
  }
  if (powerMonitor.getSystemIdleTime()<=300) return exit('deferred: active')
  setInterval(guard,20)
  session.defaultSession.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  win = new BrowserWindow({fullscreen:true,frame:false,webPreferences:{preload:path.join(__dirname,'frame-preload.cjs')}})
  const wc = win.webContents
  wc.on('before-input-event',()=>exit('input'))
  // Initialize the renderer before sending Page commands to its debugger.
  const startup = setTimeout(()=>exit('debugger startup timeout'),10000)
  await win.loadURL('about:blank')
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Page.enable')
  await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{
    source:fs.readFileSync(path.join(__dirname,'frame-probe.js'),'utf8')
  })
  clearTimeout(startup)
  const [file,...names] = process.argv.slice(2)
  for (const name of names.length ? names : Object.keys(scenarios)) {
    if (!Object.hasOwn(scenarios,name)) throw Error("Unknown scene")
    if (deadline-Date.now()<64000) return exit('deferred from '+name)
    const runs = []
    for (let i=0;i<3;i++) {
      await win.loadFile(file,{hash:'updated',query:{run:name+i}})
      const meta = await wc.executeJavaScript(`(async()=>{
        const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms))
        async function find(selector,word='') {
          for(let n=0;n<300;n++) {
            const item = [...document.querySelectorAll(selector)].find(b=>b.textContent.includes(word))
            if(item) return item
            await wait(25)
          }
          throw Error(selector+' '+word)
        }
        const build = ${JSON.stringify(scenarios[name])}
        await find('.sea canvas')
        if (build) localStorage.setItem('locopilot.yard',JSON.stringify(build))
        if ('${name}'!=='Island') {
          (await find('.landmark','Road')).click()
          await find('.island-cards button','Loco')
        }
        let visible
        if (build) {
          (await find('.island-cards button','Loco')).click()
          const drive = await find('button','Drive ▶')
          await wait(500)
          const start = performance.now()
          drive.click()
          await find('.lp-drive')
          while(document.querySelector('.lp-loading')) await wait(25)
          visible = performance.now()-start
          ;(await find('button','Guard · G')).click()
          ;(await find('.lp-cameras button','${name==='Movie'?'Movie':'Cockpit'}')).click()
        }
        await wait(1200)
        return {visible,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
          yard:localStorage.getItem('locopilot.yard'),camera:document.querySelector('.lp-cameras [aria-pressed=true]')?.textContent}
      })()`)
      const run = await record(wc)
      fs.writeFileSync(path.join(dir,name+i+'.json'),JSON.stringify({meta,...run}))
      runs.push(run)
    }
    fs.appendFileSync(path.join(dir,'batch.log'),name+' '+JSON.stringify(median(runs))+'\n')
  }
  exit('finished')
}).catch(e=>exit(e.stack))
