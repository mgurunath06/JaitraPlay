import { memo, useEffect, useRef, type ReactNode } from 'react'
import { engines, type Coach, type Config } from './data'

export const tokenCount=(value:number)=>Math.min(5,Math.ceil(value/100))

export const Tokens=memo(function Tokens({pull,load}:{pull:number,load:number}) {
  return <div className="lp-tokens">
    <span aria-label="Strength">{'💪'.repeat(pull)||'💤'}</span>
    <span aria-label="Heaviness">{'🏋️'.repeat(load)}</span>
  </div>
})

export const Cameras=memo(function Cameras({selected,change,cycle}:{cycle:()=>void,selected:number,change:(n:number)=>void}) {
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if(e.key.toLowerCase()!=='c'||e.ctrlKey||e.altKey||e.metaKey) return
      e.preventDefault()
      if(!e.repeat) cycle()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[cycle])
  return <nav className="lp-cameras" aria-label="Views">
    <button aria-label="Cycle camera" aria-keyshortcuts="C" onClick={cycle}>
      <svg aria-hidden="true" viewBox="0 0 90 60">
        <path fill="#ffcf52" d="M10 14H27L33 5H57L63 14H80V55H10Z"/>
        <circle cx="45" cy="33" r="19" fill="#143457"/>
        <path stroke="white" strokeWidth="4" fill="none" d="M56 34A11 11 0 1 1 49 23"/>
        <path fill="white" d="M44 27L55 30L52 18Z"/>
      </svg>
    </button>
    {['Cockpit','Outside','Movie'].map((name,i)=>
      <button key={name} aria-pressed={i===selected} onClick={()=>change(i)}>
        <svg aria-hidden="true" viewBox="0 0 90 44">
          <rect width="90" height="44" fill="#8bd7ff"/>
          <path fill="#388962" d="M0 27L19 7L40 26L68 4L90 24V44H0Z"/>
          {!i?<><path fill="#ddd" d="M43 22L16 44H74L47 22Z"/>
            <path stroke="#24384a" strokeWidth="5" fill="none" d="M2 42V2H88V42M25 0V36M65 0V36"/>
            <rect y="32" width="90" height="12" fill="#24384a"/><circle cx="45" cy="37" r="6" fill="white"/></>:
            <><path fill="#ffae39" stroke="#223958" d="M3 33V18H68L84 30V33Z"/>
              <path stroke="#17354b" strokeWidth="6" strokeDasharray="7 3" d="M6 24H70"/>
              <path stroke="#202e37" strokeWidth="4" d="M0 35H90"/></>}
          {i===2&&<><path stroke="#111" strokeWidth="6" strokeDasharray="6 2" d="M0 3H90M0 41H90"/>
            <circle cx="45" cy="22" r="15" fill="#152337"/><path fill="white" d="M40 13L54 22L40 31Z"/></>}
        </svg>{name}
      </button>)}
  </nav>
})

function CabPart({x,y,radius,angle,wipe=0,cheer,children}:{
  x:number,y:number,radius:number,angle?:number,wipe?:number,cheer?:number,children:ReactNode
}) {
  const svg=useRef<SVGSVGElement>(null)
  // Changing the rate keeps the blade where it is; a new duration would make it jump.
  useEffect(()=>{
    if(wipe) for(const sweep of svg.current?.getAnimations?.()??[]) sweep.updatePlaybackRate(wipe)
  },[wipe])
  return <svg ref={svg} className={'lp-cab-part'+(wipe?' lp-wipe':'')+(cheer?' lp-cheer':'')} aria-hidden="true"
    viewBox={`${-radius} ${-radius} ${2*radius} ${2*radius}`} preserveAspectRatio="none" style={{
      left:`${(x-radius)/16}%`,top:`${(y-radius)/9}%`,width:`${radius/8}%`,height:`${2*radius/9}%`,
      transform:angle===undefined?undefined:`rotate(${angle}deg)`,
    }}>{children}</svg>
}

const CabFace=memo(function CabFace({maglev}:{maglev:boolean}) {
  return <svg className="lp-cab-face" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-label="Driving desk">
      <defs><linearGradient id="shaft"><stop stopColor="#122026"/><stop offset=".45" stopColor="#eaf7fa"/><stop offset="1" stopColor="#314957"/></linearGradient></defs>
      <path d="M0 0H1600V900H0Z M200 92H1120L1160 584H153Z M1165 92H1500L1580 584H1205Z M0 95H151L103 584H0Z"
        fillRule="evenodd" fill="#42565e" stroke="#15232c" strokeWidth="14"/>
      <path d="M0 608L230 554H1370L1600 608V900H0Z" fill="#293944" stroke="#16232a" strokeWidth="10"/>
      <g transform="translate(280 676)">
        <circle r="108" fill="#13212b" stroke="url(#shaft)" strokeWidth="10"/>
        {Array.from({length:8},(_,i)=><g key={i} transform={'rotate('+(-126+i*36)+')'}>
          <path stroke="white" strokeWidth="4" d="M0 -94V-82"/>
          <text y="6" fill="white" textAnchor="middle" fontSize="19" transform={'translate(0 -67) rotate('+(126-i*36)+')'}>{(maglev?100:50)*i}</text>
        </g>)}
        <text y="47" fill="white" textAnchor="middle" fontSize="18">km/h</text>
      </g>
      {[480,610].map(x=><g key={x} transform={`translate(${x} 745)`}>
        <rect x="-52" y="-142" width="104" height="165" rx="16" fill="#15232c" stroke="#718187" strokeWidth="4"/>
      </g>)}
    </svg>
})

export const Cab=memo(function Cab({maglev=false,speed,notch,brake,wipers,night=false,cheer=0,visible=true}:{
  maglev?:boolean,speed:number,notch:number,brake:number,wipers:number,night?:boolean,cheer?:number,visible?:boolean
}) {
  return <div className="lp-cab" style={{visibility:visible?'visible':'hidden'}}>
    <CabFace maglev={maglev}/>
    <div className="lp-cab-night" aria-hidden="true" style={{opacity:night?1:0}}/>
    <div className="lp-windshield" aria-hidden="true">
      {[440,930].map(x=><CabPart key={x} x={x} y={590} radius={212} wipe={wipers}>
        <path d="M0 0L-104 -110M-206 -171L-10 -56" stroke="#17232c" strokeWidth="9"/>
      </CabPart>)}
    </div>
    <CabPart key={'needle'+cheer} cheer={cheer} x={280} y={676} radius={92} angle={-126+speed*(maglev?.36:.72)}>
      <path d="M-5 16L0 -88L5 16Z" fill="#ff7545"/>
    </CabPart>
    {[notch/8,brake].map((amount,i)=><CabPart key={i} x={480+130*i} y={745} radius={134} angle={amount*46-23}>
      <rect x="-11" y="-110" width="22" height="111" fill="url(#shaft)"/>
      <rect x="-36" y="-126" width="72" height="37" rx="14" fill={i?'#ff5340':'#ffbb25'} stroke="#13222b" strokeWidth="5"/>
      <circle r="17" fill="url(#shaft)"/>
    </CabPart>)}
  </div>
})

export function VehiclePicture({ id }: { id: Coach | Config['engine'] | 'stack' | 'mixed' }) {
  if(id==='Steam' || id==='Freight') return <svg viewBox="0 0 104 36" aria-hidden="true" className="lp-picture">
    {id==='Steam' ? <>
      <path fill="#253440" d="M5 25V13H11V5H19V13H43V4H63V25ZM67 25V13L77 8L91 12H99V25Z"/>
      <path fill="#efb738" d="M4 19H62V21H4ZM47 8H58V15H47Z"/>
      <circle cx="24" cy="5" r="4" fill="#94a3b8"/>
    </> : <>
      <path fill="#16865b" d="M4 25V12L10 6H42V25Z"/>
      <path fill="#fbd45a" d="M4 15H42V18H4Z"/>
      <path fill="#243340" d="M46 16L58 7L72 11L85 5L100 16Z"/>
      <path fill="#954833" d="M46 14H100V25H46Z"/>
    </>}
    {[13,26,39,74,92].map(x => <circle key={x} cx={x} cy="27" r="6" fill="#222" stroke="#aaa"/>)}
  </svg>
  if(id==='L0') return <svg viewBox="0 0 104 36" aria-hidden="true" className="lp-picture">
    <path d="M3 24Q4 19 22 17T55 4H99V25H3Z" fill="white" stroke="#41505c"/>
    <path d="M38 14L54 7H95V14Z" fill="#163449"/>
    <path d="M25 17H99" stroke="#ff8524" strokeWidth="3"/>
    <path d="M12 22H99" stroke="#138808" strokeWidth="3"/>
    <path d="M1 31H103" stroke="#788990" strokeWidth="5"/>
  </svg>
  const cab = id in engines
  const color = id === 'WAG12B' ? '#136776' : id === 'WDG4' ? '#cd7629' : id === 'WAG9' ? '#16865b' : id === 'WDP4D' ? '#2861b5' :
    id === 'E5' ? '#00978b' : cab ? '#e2e9ee' : id === 'covered' ? '#965439' : '#ca4036'
  return <svg viewBox="0 0 104 36" aria-hidden="true" className="lp-picture">
    <path d="M2 33H102" stroke="#788990" strokeWidth="2"/>
    {[16,26,78,88].map(x => <circle key={x} cx={x} cy="28" r="5" fill="#263542"/>)}
    <path d="M5 25H99" stroke="#233844" strokeWidth="4"/>
    {id === 'stack' ? <>{['#db672a','#3179ad','#168675','#bf3944'].map((fill,i) =>
      <rect key={i} x={7+i%2*46} y={2+Math.floor(i/2)*12} width="44" height="11" fill={fill}/>)}</> :
      id === 'mixed' ? <><rect x="6" y="6" width="30" height="18" fill="#a14b34"/>
        <rect x="38" y="6" width="32" height="18" rx="9" fill="#8197a6"/>
        <circle cx="85" cy="15" r="6" stroke="#506070" strokeWidth="6" fill="#18202c"/></> :
      id === 'tank' ? <rect x="7" y="3" width="90" height="21" rx="10" fill="#8197a6"/> :
      id === 'coal' ? <><path d="M9 15L19 5L39 9L63 4L94 15" fill="#232c36"/>
        <path d="M6 11H98L94 24H10Z" fill="#90503c"/></> :
      id === 'flat' ? <><rect x="7" y="5" width="44" height="19" fill="#bd5636"/>
        <rect x="53" y="5" width="44" height="19" fill="#30669c"/></> :
      <><path d={id === 'VB' || id === 'VBS' || id === 'E5' ? 'M5 24Q9 17 33 4H98V24Z' : 'M6 24V7Q6 4 10 4H94Q98 4 98 7V24Z'}
        stroke="#41505c" fill={color}/>
        {id !== 'covered' && <path d={cab ? 'M30 11H94' : 'M10 11H94'} stroke="#163449" strokeWidth="7" strokeDasharray="9 3"/>}
        <path d="M17 19H98" stroke={id === 'E5' ? '#fe4589' : cab ? '#ec9526' : '#f2dfbd'} strokeWidth="3"/>
        {id === 'slr' && <path d="M76 6L93 22M93 6L76 22" stroke="#ffe146" strokeWidth="4"/>}</>}
  </svg>
}
