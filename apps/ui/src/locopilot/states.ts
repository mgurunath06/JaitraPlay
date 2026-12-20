import type { Segment } from './data'

export const scripts:Record<string,string>={
  Thiruvananthapuram:'തിരുവനന്തപുരം', Kochi:'കൊച്ചി', Kasaragod:'കാസർഗോഡ്',
  Sakleshpur:'ಸಕಲೇಶಪುರ', Subrahmanya:'ಸುಬ್ರಹ್ಮಣ್ಯ', Bengaluru:'ಬೆಂಗಳೂರು', Mysuru:'ಮೈಸೂರು',
  Vijayawada:'విజయవాడ', Rajahmundry:'రాజమహేంద్రవరం', Visakhapatnam:'విశాఖపట్నం', Araku:'అరకు',
  Jaipur:'जयपुर', Jodhpur:'जोधपुर', Jaisalmer:'जैसलमेर',
}

type Put=(color:number,x:number,lane:number,y:number,w:number,h:number,l:number,
  tilt?:number,round?:boolean,roll?:number,yaw?:number)=>void

// Shared chunk batches keep repeated silhouettes off the draw-call list.
export function regional(put:Put,place:string,x:number,s:Segment) {
  const desert=place==='Jaisalmer', ghat=place==='Subrahmanya', kerala=place==='Kasaragod'
  const port=s.region==='Port'||s.region==='Bay of Bengal'
  const n=Math.sin(x*.179)
  if(s.tunnel) return
  if(s.bridge) {
    if(s.region==='Godavari') for(const lane of [-10,3.7]) {
      put(0x586d79,x,lane,4,.38,.45,10,x%10?1.047:-1.047)
      put(0x586d79,x,lane,8.3,.5,.5,5.1)
    }
    return
  }
  if(ghat&&x%10===0) for(const side of [-1,1]) {
    const lane=side*(24+7*n)
    put(0x664732,x,lane,5,.8,13,.8)
    put(0x205939,x,lane,12+n*4,7,8,8,0,true)
    put(0x368141,x+4,lane*1.7,16,12,15+n*5,12,0,true)
  }
  if(kerala&&s.region!=='Arabian Sea'&&x%160===40) {
    const lane=30+9*n
    put(0x633921,x,lane,-.6,2.5,.85,9.5,0,true)
    put(0xe1ac53,x,lane,1,4,2.3,12)
    put(0x92612f,x,lane,2.2,2.5,1,7,0,true)
    for(let j=-4;j<=4;j+=2) put(0x293b42,x+j,lane,1,4.1,1.3,1.4)
  }
  if(port) {
    put(0x368797,x,125,-.55,220,.5,5.2)
    if(x%100===0) put(0x497955,x,-135,0,75,45+22*n,82,0,true)
    if(s.region==='Port'&&x%80===0) {
      for(const d of [-6,6]) put(0xf79a29,x+d,31,12,2,26,2)
      put(0xf79a29,x,39,25,43,2,15)
      put(0x38475a,x,53,17,.3,15,.3)
      put(0xb94129,x,53,10,4,4,13)
      put(0x38475a,x,62,1,15,5,65)
    }
  }
  if(desert&&x%80===0) for(const side of [-1,1])
    put(0xe9ae53,x,side*105,-3,72,16+10*n,68,0,true)
  if(desert&&x%200===60) {
    const tan=0xa4602b
    for(const d of [-.8,.8]) for(const side of [-.3,.3]) put(tan,x+d,13+side,.12,.17,1.9,.17)
    put(tan,x,13,1,.47,.55,1.3,0,true)
    put(tan,x,13,1.5,.45,.55,.7,0,true)
    put(tan,x-1.3,13,1.6,.23,.95,.25,.4,true)
    put(tan,x-1.85,13,2.4,.22,.24,.48,0,true)
  }
  const palace=place==='Mysuru'&&x>=3000
  if((palace||desert&&s.region!=='Thar'&&s.region!=='Jodhpur')&&x%400===80) {
    const stone=palace?0xffe3af:s.region==='Jaipur'?0xed907a:0xd69639
    const y=s.region==='Hill forts'?26:0
    if(y) put(0x986d45,x,62,0,47,29,57,0,true)
    put(stone,x,62,y+8,20,19,58)
    for(let i=-2;i<=2;i++) {
      const h=i?21:29
      put(stone,x+i*13,55,y+h/2,10,h,10)
      put(palace?0xb9433e:stone,x+i*13,55,y+h,6,6,6,0,true)
      put(0xffcb24,x+i*13,55,y+h+6,.6,4,.6)
      for(const j of [-3,0,3]) put(0x553626,x+i*13+j,49.9,y+12,.3,5,1.6)
    }
  }
  if(x%120===0&&!port) {
    const wall=desert?(s.region==='Jodhpur'?0x4185d6:0xefaf77):kerala?0xffedbb:0xf3b889
    put(wall,x,-38,2,9,5,13)
    for(const d of [-4,0,4]) put(0x38475a,x+d,-33.4,2,.2,2,2)
    for(const side of [-1,1]) put(desert?wall:0xad492c,x,-38+side*2.5,desert?4.6:5.5,6,.5,15,0,false,desert?0:-side*.4)
  }
  if(!ghat&&!port&&x%20===0) for(let i=0;i<6;i++)
    put(desert?0xbe933c:kerala?0x92bb33:0x659233,x,-48-i*2,-.3,1,1,19)
}
