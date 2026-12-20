// Loaded only in the isolated benchmark profile, before React initializes.
const {contextBridge} = require('electron')
contextBridge.exposeInMainWorld('jaitra', {
  getSnapshot:async()=>({apiVersion:'1.0',type:'STATE_SNAPSHOT',payload:{
    appState:'HUB',childDisplayName:'Pilot',companionName:'Mimo',
    capabilities:{voice:'DISABLED',camera:'DISABLED'},activities:[]
  }}),
  stickers:async()=>[{activity:'wash',amount:6,latest:'2026-12-20',prior:null}],
  identity:async()=>null, gameFocus:async()=>{}, noteActivity:async()=>{},
  learning:async()=>({history:{},fresh:0,rate:0})
})
