export function Tokens({pull,load}:{pull:number,load:number}) {
  const count=(value:number)=>Math.min(5,Math.ceil(value/100))
  return <div className="lp-tokens">
    <span aria-label="Strength">{'💪'.repeat(count(pull))||'💤'}</span>
    <span aria-label="Heaviness">{'🏋️'.repeat(count(load))}</span>
  </div>
}

export function Cameras({selected,change}:{selected:number,change:(n:number)=>void}) {
  return <nav className="lp-cameras" aria-label="Views">
    {['Cockpit','Outside','Movie'].map((name,i)=>
      <button key={name} aria-pressed={i===selected||(i===1&&selected>2)} onClick={()=>change(i)}>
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
}

export function Cab({speed,notch,brake,wet,horn}:{
  speed:number,notch:number,brake:number,wet:boolean,horn:()=>void
}) {
  return <div className="lp-cab">
    <svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-label="Driving desk">
      <defs>
        <linearGradient id="desk" x2="0" y2="1">
          <stop stopColor="#a6bdba"/><stop offset=".14" stopColor="#52676a"/>
          <stop offset=".6" stopColor="#293944"/><stop offset="1" stopColor="#0c1723"/>
        </linearGradient>
        <linearGradient id="shaft"><stop stopColor="#122026"/><stop offset=".45" stopColor="#eaf7fa"/><stop offset="1" stopColor="#314957"/></linearGradient>
      </defs>
      <path d="M0 0H1600V900H0Z M200 92H1120L1160 584H153Z M1165 92H1500L1580 584H1205Z M0 95H151L103 584H0Z"
        fillRule="evenodd" fill="url(#desk)" stroke="#15232c" strokeWidth="14"/>
      {[440,930].map(x=><g key={x} transform={'translate('+x+' 590)'}>
        <g className={wet?'lp-wipe':''} stroke="#17232c" strokeWidth="9">
          <path d="M0 0L-104 -110M-206 -171L-10 -56"/>
        </g>
      </g>)}
      <path d="M0 608L230 554H1370L1600 608V900H0Z" fill="url(#desk)" stroke="#16232a" strokeWidth="10"/>
      <g transform="translate(280 676)">
        <circle r="108" fill="#13212b" stroke="url(#shaft)" strokeWidth="10"/>
        {Array.from({length:8},(_,i)=><g key={i} transform={'rotate('+(-126+i*36)+')'}>
          <path stroke="white" strokeWidth="4" d="M0 -94V-82"/>
          <text y="6" fill="white" textAnchor="middle" fontSize="19" transform={'translate(0 -67) rotate('+(126-i*36)+')'}>{50*i}</text>
        </g>)}
        <path d="M-5 16L0 -88L5 16Z" fill="#ff7545" transform={'rotate('+(-126+speed*.72)+')'}/>
        <text y="47" fill="white" textAnchor="middle" fontSize="18">km/h</text>
      </g>
      {[notch/8,brake].map((amount,i)=><g key={i} transform={'translate('+(480+130*i)+' 745)'}>
        <rect x="-52" y="-142" width="104" height="165" rx="16" fill="#15232c" stroke="#718187" strokeWidth="4"/>
        <g transform={'rotate('+(amount*46-23)+')'}>
          <rect x="-11" y="-110" width="22" height="111" fill="url(#shaft)"/>
          <rect x="-36" y="-126" width="72" height="37" rx="14" fill={i?'#ff5340':'#ffbb25'} stroke="#13222b" strokeWidth="5"/>
        </g>
        <circle r="17" fill="url(#shaft)"/>
      </g>)}
    </svg>
    <button aria-label="Cab horn" onClick={horn}>📣</button>
  </div>
}
