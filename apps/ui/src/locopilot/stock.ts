import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Train } from './physics'

const black=0x1c242b, grey=0x59646b, silver=0xb4babe, ivory=0xf7f4e9, blue=0x114898
const glass=0x12364c, red=0xca291e, yellow=0xf4b733
const box=new T.BoxGeometry().toNonIndexed()
const cylinder=new T.CylinderGeometry(.5,.5,1,20).toNonIndexed()

const classes:Record<string,string>={chair:'AC CHAIR CAR',ac3:'AC 3 TIER',sleeper:'SLEEPER',general:'GENERAL',pantry:'PANTRY CAR'}

// A continuous faceted load with deterministic lumps and tiled mineral grain.
function coalLoad(length:number,segments:number) {
  const heap=new T.PlaneGeometry(2.8,length,8,segments).rotateX(-Math.PI/2)
  const {position:p,uv}=heap.attributes
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),z=p.getZ(i)
    const ridge=(1-(x/1.4)**2)*Math.min(1,length/2-Math.abs(z))
    p.setY(i,ridge*(.55+.12*Math.cos(z*1.6)+.09*Math.sin(i*47)))
    uv.setXY(i,x,z)
  }
  const g=heap.toNonIndexed()
  g.computeVertexNormals()
  return g
}

// Bake each prototype once. Separate glass preserves the sharp sky reflection.
export function prototypeFor(kind:string,level:number,winter=false,royal=false) {
  const pieces:T.BufferGeometry[][]=[[],[]]
  function part(color:number,x:number,y:number,z:number,w:number,h:number,d:number,
    rx=0,ry=0,rz=0,shape:T.BufferGeometry=box) {
    const g=shape.clone().scale(w,h,d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z)
    const rgb=new T.Color(color), colors=new Float32Array(g.attributes.position.count*3)
    // Bake contact shade beneath the solebar and on downward-facing surfaces.
    const {position,normal}=g.attributes
    for(let i=0;i<position.count;i++) {
      const ao=.76+.24*T.MathUtils.smoothstep(position.getY(i),.4,1.6)+.22*Math.min(0,normal.getY(i))
      colors[3*i]=rgb.r*ao
      colors[3*i+1]=rgb.g*ao
      colors[3*i+2]=rgb.b*ao
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    pieces[+(color===glass)].push(g)
  }
  const near=level===0, far=level===2
  const twin=kind==='WAG12B', high=twin||kind==='WAG9High'
  const diesel=kind==='WDP4D'||kind==='WDG4', electric=high||kind.startsWith('WAP7')||kind==='WAG9'
  const bullet=kind.startsWith('E5')
  const motor=diesel||electric, nose=kind==='cab'||kind==='E5cab', vb=nose||kind==='VB'||kind==='VBS'||bullet, van=kind==='slr'
  const paint=royal?0x782046:twin?0x136776:kind==='WDG4'?0xcd7629:kind.startsWith('WAG9')?0x187045:diesel?blue:electric||vb?ivory:red
  const stripe=high?yellow:bullet?0xe13a82:kind==='VBS'?0xed8c26:kind==='WAG9'?yellow:diesel?ivory:electric?red:vb?blue:silver
  const band=kind==='general'?0x177052:kind==='sleeper'?0x234986:kind==='ac3'?0x582559:0x992422
  if(kind==='stack'||kind==='coils') {
    part(black,0,1.04,0,3,.31,22.9)
    if(kind==='stack') {
      const colors=[0xb44030,0x226697,0x108779,0xe79b28]
      colors.forEach((color,i)=>{
        const y=2.48+Math.floor(i/2)*2.57, z=i%2?5.55:-5.55
        part(color,0,y,z,2.56,2.53,11)
        if(!far) for(const side of [-1,1]) for(let j=-5;j<=5;j++)
          part(color,side*1.29,y,z+j,.08,2.5,.12)
      })
    } else for(const z of [-8,-4,0,4,8]) {
      part(0x75472d,0,1.36,z,2.7,.35,2.4)
      part(silver,0,2.61,z,2.24,2.5,2.24,0,0,Math.PI/2,cylinder)
      if(!far) {
        part(black,0,2.61,z,.75,2.53,.75,0,0,Math.PI/2,cylinder)
        for(const x of [-.8,.8]) part(grey,x,2.61,z,2.27,.1,2.27,0,0,Math.PI/2,cylinder)
      }
    }
    return [mergeGeometries(pieces[0]),null]
  }
  if(far&&!kind.startsWith('truck')&&!bullet) {
    const freight=kind==='BOXN'||kind==='brakeVan'
    part(freight?0x984935:kind==='Steam'?(royal?0x782046:0x164b41):kind.startsWith('L0')?ivory:paint,
      0,freight?2.1:2.5,0,3.2,freight?2.3:3.4,23)
    return [mergeGeometries(pieces[0]),null]
  }
  if(kind==='Steam') {
    const brass=royal?0xffce58:0xdaaa52, green=royal?0x782046:0x164b41
    part(red,0,1.12,-4.2,3,.32,14.4)
    part(green,0,2.61,-5.62,2.32,10.8,2.32,Math.PI/2,0,0,cylinder)
    part(black,0,2.61,-10,2.36,2.44,2.36,Math.PI/2,0,0,cylinder)
    part(brass,0,2.61,-11.26,1.76,.1,1.76,Math.PI/2,0,0,cylinder)
    part(black,0,2.61,-11.34,1.64,.1,1.64,Math.PI/2,0,0,cylinder)
    part(ivory,0,3.23,-11.46,.42,.24,.42,Math.PI/2,0,0,cylinder)
    for(const z of [-8,-5,-2]) part(brass,0,2.61,z,2.36,.08,2.36,Math.PI/2,0,0,cylinder)
    part(black,0,3.96,-9.8,.59,1,.59,0,0,0,cylinder)
    part(brass,0,4.43,-9.8,.76,.14,.76,0,0,0,cylinder)
    part(green,0,3.83,-5,.92,.67,.92,0,0,0,cylinder)
    part(green,0,2.68,1,3,2.9,3.6)
    part(glass,0,3.18,1,3.04,1.12,2.52)
    part(black,0,4.18,1,3.28,.19,4)
    part(green,0,2,7.36,3.05,2.38,8)
    part(brass,0,2.5,7.36,3.08,.1,8)
    part(black,0,3.21,6.48,1,1,1,0,0,0,coalLoad(6,near?24:6))
    part(black,0,3.26,10.4,1.22,.18,1.22,0,0,0,cylinder)
    part(brass,0,3.38,10.4,.99,.09,.99,0,0,0,cylinder)
    part(brass,.72,3.98,-1.5,.16,.68,.16,0,0,0,cylinder)
    if(near) for(const s of [-1,1]) {
      part(brass,s*1.24,2.83,-5.8,.045,.045,9.8)
      for(const z of [-10,-7,-4,-1]) part(brass,s*1.17,2.83,z,.18,.06,.06)
      part(green,s*1.53,3.18,1,.06,1.18,.12)
      part(silver,s*1.55,2.05,2.39,.05,1.68,.05)
    }
    for(const side of [-1,1]) {
      for(const z of [-10,-8.7,1,4.5,6,9,10.5,-6.6,-4.55,-2.5]) {
        const d=z>-7&&z<0?1.85:1
        part(black,side*1.08,d/2,z,d,.31,d,0,0,Math.PI/2,cylinder)
        if(!far) {
          part(red,side*1.26,d/2,z,d*.8,.06,d*.8,0,0,Math.PI/2,cylinder)
          part(silver,side*1.31,d/2,z,.32,.09,.32,0,0,Math.PI/2,cylinder)
        }
      }
      part(grey,side*1.35,1,-8.35,.62,1.65,.62,Math.PI/2,0,0,cylinder)
      part(silver,side*1.42,.86,-5.2,.12,.17,6)
    }
    return pieces.map(group=>group.length?mergeGeometries(group):null)
  }
  if(kind==='brakeVan') {
    part(black,0,1.1,0,3,.35,22.8)
    part(0x984935,0,2.5,0,3,2.6,15)
    part(glass,0,3,0,3.04,.78,15.04)
    part(ivory,0,3.9,0,3.25,.22,17)
    for(const z of [-11,11]) {
      part(yellow,0,2.24,z,3,.1,.1)
      for(const x of [-1.4,0,1.4]) part(yellow,x,1.73,z,.09,1,.09)
    }
    if(near) for(const side of [-1,1]) {
      for(const z of [7.6,8.35]) part(yellow,side*1.56,1.98,z,.06,3.66,.06)
      for(let j=0;j<11;j++) part(silver,side*1.56,.31+j*.32,7.98,.07,.055,.8)
      for(const end of [-1,1]) part(yellow,side*1.42,2.24,end*9.25,.06,.07,3.5)
      for(let j=-7;j<=7;j+=2) part(0x76372a,side*1.53,3,j,.07,.89,.15)
    }
    part(black,0,2.25,11.12,.53,.53,.2)
    part(0xff2414,0,2.25,11.26,.38,.12,.38,Math.PI/2,0,0,cylinder)
    return pieces.map(group=>group.length?mergeGeometries(group):null)
  }
  if(kind.startsWith('L0')) {
    const cab=kind==='L0cab'
    // Taper a rounded shell over the leading 15 m, keeping the belly level.
    const hull=new T.CylinderGeometry(1,1,23.36,near?32:16,cab?32:1).rotateX(Math.PI/2).toNonIndexed()
    const rounded=(a:number)=>Math.sign(a)*Math.abs(a)**.45
    const p=hull.attributes.position
    for(let i=0;i<p.count;i++) {
      const z=p.getZ(i), t=cab?T.MathUtils.smoothstep(-z,-3.4,11.68):0
      p.setXYZ(i,1.64*rounded(p.getX(i))*(1-.73*t),.32+1.625*(rounded(p.getY(i))+1)*(1-.81*t),z)
    }
    hull.computeVertexNormals()
    part(0xfafafa,0,0,0,1,1,1,0,0,0,hull)
    const z=cab?7:0,d=cab?8.2:22
    for(const [i,color] of [0x138808,0xffffff,0xff8524].entries())
      part(color,0,1.26+i*.14,z,3.31,.14,d)
    if(cab) part(glass,0,3.07,-.75,2.35,.13,3.6,-.205)
    if(!far) {
      part(0x17283d,0,2.64,z,3.29,.74,d)
      part(0x374456,0,1.97,11.73,3.05,2.79,.28)
      if(!cab) part(0x374456,0,1.97,-11.73,3.05,2.79,.28)
      for(let j=cab?5:-10;j<=10;j++) {
        part(glass,0,2.64,j,3.30,.58,.76)
        if(near&&j%2===0) {
          part(grey,0,1.94,j+.5,3.29,.59,.022)
          for(const s of [-1,1]) {
            part(black,s*1.47,.76,j,.36,.58,1.85)
            part(silver,s*1.66,.76,j,.04,.32,1.58)
            part(0x28649c,s*1.69,.76,j,.025,.1,1.34)
          }
        }
      }
      for(const side of [-1,1]) {
        for(const [i,color] of [0x138808,0xffffff,0xff8524].entries())
          part(color,side*1.658,2.44+i*.23,3.7,.025,.23,1.04)
        part(0x000080,side*1.68,2.67,3.7,.19,.03,.19,0,0,Math.PI/2,cylinder)
      }
    }
    return pieces.map(group=>group.length?mergeGeometries(group):null)
  }
  if(kind.startsWith('truck')) {
    part(black,0,.85,0,2.45,.43,3.65)
    const freight=kind==='truckFreight'
    if(near) for(const s of [-1,1]) {
      if(freight) {
        for(const a of [-1,1]) part(grey,s*1.29,.63,a*.61,.18,.19,1.28,-a*.31)
        for(let j=0;j<5;j++) part(silver,s*1.28,.44+j*.09,0,.21,.045,.6)
      } else if(kind==='truck') {
        part(grey,s*1.23,.54,0,.22,.17,2.4)
        part(black,s*1.23,.82,0,.5,.45,.75,0,0,0,cylinder)
      }
    }
    if(!far) for(const z of kind==='truck3'?[-1.55,0,1.55]:freight?[-1.02,1.02]:[-1.18,1.18]) {
      part(black,0,.6,z,.24,2.45,.24,0,0,Math.PI/2,cylinder)
      for(const s of [-1,1]) {
        part(grey,s*.87,.6,z,.98,.16,.98,0,0,Math.PI/2,cylinder)
        part(grey,s*1.26,.65,z,.23,.42,.46)
        if(near) {
          if(kind==='truck') part(silver,s*1.04,.6,z,.69,.08,.69,0,0,Math.PI/2,cylinder)
          part(black,s*1.01,.59,z+.48,.14,.42,.11)
          part(grey,s*1.18,.96,z,.16,.12,.85)
          part(silver,s*1.39,.64,z,.24,.05,.24,0,0,Math.PI/2,cylinder)
          if(!freight) for(let j=0;j<5;j++) part(grey,s*1.29,.66+j*.085,z+.38,.29,.056,.29,0,0,0,cylinder)
        }
      }
    }
  } else {
    function shell(x:number,y:number,z:number,w:number,h:number,d:number,r:number) {
      part(paint,x,y,z,1,1,1,0,0,0,far?box.clone().scale(w,h,d):new RoundedBoxGeometry(w,h,d,near?3:1,r))
    }
    part(black,0,1.12,0,3.08,.3,22.7)
    part(grey,0,.83,0,2.18,.74,8)
    part(black,0,1,-11.51,.42,.36,1)
    if(kind==='tank') {
      part(silver,0,2.78,0,2.92,21,2.92,Math.PI/2,0,0,cylinder)
      for(const z of [-8,-3,3,8]) part(black,0,2.78,z,3,.18,3,Math.PI/2,0,0,cylinder)
      part(grey,0,4.32,0,1,.27,1)
    } else if(kind==='BOXN') {
      for(const side of [-1,1]) {
        part(0x984935,1.48*side,2.21,0,.14,2,22)
        part(0x984935,0,2.21,10.95*side,3,2,.15)
        part(0x693827,side*1.52,3.23,0,.24,.17,22.25)
        part(0x693827,0,3.23,11*side,3,.17,.21)
        for(let z=-10;z<=10;z+=2) {
          part(0x713527,1.58*side,2.21,z,.1,2,.13)
          if(near) part(0xb85e3c,1.64*side,2.21,z,.05,2,.23)
        }
      }
      part(black,0,3.15,0,2.87,.09,21.8)
      part(black,0,3.16,0,1,1,1,0,0,0,coalLoad(21.8,near?72:16))
      return pieces.map(group=>group.length?mergeGeometries(group):null)
    } else if(kind==='coal'||kind==='flat'||kind==='covered') {
      const h=kind==='coal'?1.95:2.94
      for(const z of [-5.5,5.5]) {
        part(kind==='flat'&&z<0?blue:0x984935,0,1.25+h/2,z,3,h,10.87)
        if(!far) for(const side of [-1,1]) for(let j=-5;j<=5;j++)
          part(grey,side*1.51,1.25+h/2,z+j,.07,h,.11)
      }
      if(kind==='coal') for(let j=-10;j<=10;j++) part(black,0,3.2,j,2.84,.42+.23*Math.cos(j*5),1.05)
      if(kind==='covered') part(silver,0,4.24,0,3.15,.15,22)
    } else if(bullet) {
      const hull=new T.BoxGeometry(3.24,3.06,22.6,1,1,48).toNonIndexed()
      const p=hull.attributes.position
      for(let i=0;i<p.count;i++) {
        const t=nose?T.MathUtils.smoothstep(-p.getZ(i),3,11.3):0
        p.setX(i,p.getX(i)*(1-.72*t))
        p.setY(i,(p.getY(i)+1.53)*(1-.8*t)-1.53+.23*t)
      }
      hull.computeVertexNormals()
      part(0x008e86,0,2.78,0,1,1,1,0,0,0,hull)
      const z=nose?4:0,d=nose?14.5:22
      part(ivory,0,1.77,z,3.27,1,d)
      part(stripe,0,2.32,z,3.29,.12,d)
      if(nose) part(glass,0,3.54,-6,2.16,.16,2.22,-.39)
      if(!far) for(let j=nose?-3:-10;j<=10;j++) part(glass,0,3.1,j,3.28,.72,.74)
    }
    if(bullet||['tank','coal','flat','covered'].includes(kind))
      return pieces.map(group=>group.length?mergeGeometries(group):null)
    if(winter) {
      part(0xf4fbff,0,4.58,nose?1.5:0,1,1,1,0,0,0,new RoundedBoxGeometry(2.46,.18,nose?17:20,1,.09))
      if(nose&&near) for(let j=-3;j<=3;j++)
        part(0xffc47b,0,3.31+j*.15,-10.12+j*.185,2.2,.014,.018,-.68)
    }
    if(!motor&&!nose) for(const end of [-1,1]) {
      part(black,0,2.52,end*11.47,1.39,2.47,.4)
      if(near) for(let j=0;j<4;j++) part(grey,0,2.52,end*(11.36+.1*j),1.46,2.53,.04)
    }
    if(diesel) {
      shell(0,2.74,0,2.27,3,16.9,.15)
      for(const end of [-1,1]) shell(0,2.72,end*9.78,3.21,3.04,3.1,.24)
      for(const z of [-5,-3,4]) part(black,0,4.31,z,1.86,.15,1.86,0,0,0,cylinder)
    } else {
      const hull=new RoundedBoxGeometry(3.24,3.12,22.6,near?3:1,.36)
      if(nose) {
        const p=hull.attributes.position
        // Sweep the upper cab back and pinch the pilot below the windscreen.
        for(let i=0;i<p.count;i++) {
          const y=p.getY(i), z=p.getZ(i), t=T.MathUtils.smoothstep(-z,7,11)
          p.setX(i,p.getX(i)*(1-t*.19))
          p.setZ(i,z+t*(.22+Math.max(0,y+.46)*1.24+Math.max(0,-y-.46)*.4))
        }
        hull.computeVertexNormals()
      }
      part(paint,0,2.77,0,1,1,1,0,0,0,hull)
      if(!motor) {
        const roof=new T.CylinderGeometry(1,1,1,near?24:12).toNonIndexed()
        part(vb?ivory:silver,0,4.22,nose?1.5:0,1.48,nose?19:22.2,.31,Math.PI/2,0,0,roof)
        if(vb) part(ivory,0,4.39,nose?1.5:0,1,1,1,0,0,0,new RoundedBoxGeometry(2.18,.29,nose?16:19,1,.14))
        else if(near) for(let j=-3;j<=3;j++) part(grey,0,4.54,j,.55,.14,.4)
      } else part(silver,0,4.31,0,2.48,.12,20)
    }
    if(nose) {
      part(blue,0,1.6,-10.87,2.58,.59,.33,-.32)
      part(black,0,1.74,-11.13,1.32,.27,.11)
      if(near) for(const s of [-1,1]) {
        part(blue,s*1.15,2.05,-11.07,.24,.55,.12,0,0,-s*.54)
        part(black,s*.92,2.23,-11.06,.58,.31,.14)
      }
      part(black,0,3.24,-9.94,2.6,.12,2.48,-.68)
      part(glass,0,3.24,-10.03,2.38,.12,2.16,-.68)
    }
    if(electric||kind==='VB') {
      for(const z of [-6,6]) {
        if(high && z>0) {
          for(const side of [-1,1]) {
            part(red,side*.43,5.23,z-.64,.09,.09,1.95,.84)
            part(red,side*.43,6.66,z-.64,.09,.09,1.95,-.84)
          }
          part(black,0,7.39,z,1.92,.09,.21)
          continue
        }
        const raised=z>0
        for(const s of [-1,1]) {
          part(black,s*.56,4.49,z,.22,.26,.22,0,0,0,cylinder)
          part(red,s*.42,raised?4.86:4.62,z-.62,.063,.068,1.48,raised?.42:.06)
          part(red,s*.42,raised?5.35:4.71,z-.62,.058,.06,1.42,raised?-.33:-.06)
        }
        part(black,0,raised?5.59:4.78,z,1.92,.09,.21)
      }
      if(near) for(let i=0;i<9;i++) part(grey,0,4.51,-2+i*.48,1.54,.31,.19)
    } else if(!diesel&&!vb) for(const z of [-6,6]) {
      part(silver,0,4.56,z,2.1,.35,2.86)
      if(near) for(let j=-5;j<=5;j++) part(grey,0,4.74,z+j*.21,1.72,.025,.095)
    }
    if(near&&motor) for(const s of [-1,1]) {
      part(grey,s*.35,4.44,-10,.18,.74,.18,Math.PI/2,0,0,cylinder)
      part(black,s*.35,4.44,-10.36,.29,.1,.29,Math.PI/2,0,0,cylinder)
    }
    if(near&&!motor&&!vb) for(const end of [-1,1]) {
      part(grey,0,1,end*11.62,.54,.4,.31)
      for(const s of [-1,1]) part(black,s*.96,1.18,end*11.47,.38,.36,.38,Math.PI/2,0,0,cylinder)
    }
    for(const s of [-1,1]) {
      const wall=diesel?1.14:1.63
      const length=diesel?16.5:nose?18:21.96
      part(stripe,s*wall,1.75,nose?2:0,.042,motor?.58:.84,length)
      if(!motor) {
        part(vb?blue:band,s*wall,3,nose?1:0,.04,1.16,nose?16:18.3)
        part(vb?0xf39231:band,s*1.66,2.13,nose?2:0,.025,.13,length)
      }
      if(diesel&&!far) {
        part(yellow,s*1.54,2.17,0,.04,.04,16.6)
        for(let i=-8;i<=8;i+=2) part(yellow,s*1.54,1.7,i,.04,.98,.04)
      }
      if(!far) {
        part(silver,s*wall,2.23,nose?2:0,.055,.052,length)
        for(let j=0;j<12;j++) {
          const z=j*1.51-8.3
          if((nose&&z< -6.5)||(motor&&Math.abs(z)>7.7)||(van&&Math.abs(z)<5)) continue
          if(motor&&Math.abs(z)<3) continue
          if(near) {
            part(grey,s*wall,2.86,z+.72,.046,2.54,.015)
            if(!motor) for(const edge of [-1,1]) {
              part(black,s*(wall+.069),3,z+edge*.64,.052,1,.046)
              part(black,s*(wall+.069),3+edge*.49,z,.052,.046,1.32)
            }
          }
          part(motor?black:glass,s*(wall+.038),3,z,.041,motor?1.27:.94,1.25)
          if(near&&(motor||kind==='general'||kind==='sleeper'))
            for(let k=0;k<6;k++) part(grey,s*(wall+.07),2.57+k*.17,z,.038,.042,1.26)
        }
        if(van) for(const z of [-2.44,2.44]) {
          part(grey,s*1.65,2.61,z,.09,2.58,4.4)
          if(near) for(let i=0;i<20;i++) part(silver,s*1.71,1.48+i*.118,z,.04,.042,4.28)
        }
        for(const end of [-1,1]) {
          if(nose&&end<0) continue
          const z=end*(motor?8.94:9.89)
          part(motor?paint:vb?stripe:grey,s*1.636,2.61,z,.048,2.58,1.08)
          if(near&&!motor) {
            part(black,s*1.678,3.94,z,.055,.08,1.76)
            part(silver,s*1.68,2.22,z+.34,.06,.26,.054)
            part(black,s*1.68,1.37,z,.05,.08,1.12)
          }
          part(glass,s*1.67,3.14,z,.048,.9,.79)
          if(motor) part(glass,s*1.629,3.22,end*10.28,.05,1,1.3)
          if(near) {
            for(const a of [-1,1]) part(silver,s*1.704,2.25,z+a*.51,.043,1.7,.045)
            for(let k=0;k<3;k++) part(grey,s*1.49,.55+k*.24,z,.35,.07,.99)
          }
        }
        if(near) for(let j=-3;j<=3;j++) part(grey,s*1.16,.79,j*1.21,.42,.63,1.12)
      }
      if(twin) part(black,0,2.6,11.52,2.3,2.8,.5)
      if(motor) for(const end of [-1,1]) {
        if(twin && end===1) continue
        part(black,s*.71,3.23,end*11.34,1.36,1.15,.09)
        part(glass,s*.71,3.23,end*11.4,1.22,1,.055)
        part(stripe,s*.74,1.85,end*11.32,1.48,.52,.09)
        part(black,s*.94,1.26,end*11.48,.46,.34,.46,Math.PI/2,0,0,cylinder)
        if(near) {
          part(black,s*.69,3.1,end*11.45,.048,.84,.04,0,0,s*.62)
          for(let j=0;j<5;j++) part(grey,s*.72,2.85+j*.19,end*11.48,1.31,.018,.03)
          part(yellow,s*1.31,2.33,end*11.39,.074,.58,.07)
        }
      }
      if(motor||nose) part(ivory,s*.92,2.23,nose?-11.14:-11.4,.38,.21,.14)
      if(van) {
        part(yellow,0,2.72,11.35,.15,2.5,.08,0,0,s*.76)
        part(red,s*.96,1.84,11.39,.19,.19,.1)
      }
    }
  }
  return pieces.map(group=>group.length?mergeGeometries(group):null)
}

export function detail(distance:number,quality:number) {
  const d=distance*(1+quality*.55)
  return d<64?0:d<185?1:2
}

export function fleet(scene:T.Scene,train:Train,grime:T.Texture) {
  const wet=train.route.some(s=>s.wet)
  const materials=[new T.MeshStandardMaterial({vertexColors:true,map:grime,bumpMap:grime,
    bumpScale:.014,metalness:.36,roughness:wet?.19:.41}),
    new T.MeshStandardMaterial({vertexColors:true,metalness:.52,roughness:.07})]
  const royal=train.config.engine==='Steam'&&train.route.at(-1)?.station==='Jaisalmer'
  const winterRoute=train.route.at(-1)?.station==='Srinagar'
  const baked=new Map<string,T.BufferGeometry>()
  function install(model:T.Group) {
    model.traverse(node=>{
      // The legacy GLB predates the detailed stock. Only reuse its distant meshes.
      if(royal||winterRoute&&/^(cab|VB)2/.test(node.name)) return
      if(node instanceof T.Mesh&&/2(Body|Glass)$/.test(node.name)) baked.set(node.name,node.geometry)
    })
    for(const [key,group] of batches) group.forEach((mesh,i)=>{
      const geometry=baked.get(key+(i?'Glass':'Body'))
      if(geometry) {
        mesh.geometry.dispose()
        mesh.geometry=geometry
      }
    })
  }
  const batches=new Map<string,T.InstancedMesh[]>()
  const byLevel=[new Map<string,T.InstancedMesh[]>(),new Map<string,T.InstancedMesh[]>(),new Map<string,T.InstancedMesh[]>()]
  const dynamic:T.InstancedMesh[]=[]
  const size=train.cars.length+2
  function place(kind:string,level:number,matrix:T.Matrix4) {
    let group=byLevel[level].get(kind)
    if(!group) {
      const key=kind+level
      group=[]
      const winter=winterRoute && (kind==='VB'||kind==='cab')
      const parts=!winter&&baked.has(key+'Body')?[baked.get(key+'Body'),baked.get(key+'Glass')]:prototypeFor(kind,level,winter,royal)
      parts.forEach((geometry,i)=>{
        if(!geometry) return
        const mesh=new T.InstancedMesh(geometry,materials[i],size*2)
        mesh.count=0
        mesh.frustumCulled=false
        mesh.castShadow=level<2
        mesh.receiveShadow=true
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        scene.add(mesh)
        dynamic.push(mesh)
        group!.push(mesh)
      })
      byLevel[level].set(kind,group)
      batches.set(key,group)
    }
    for(const m of group) {
      m.visible=true
      m.setMatrixAt(m.count++,matrix)
      m.instanceMatrix.needsUpdate=true
    }
  }
  const temp=new T.Object3D()
  const hitches=new T.InstancedMesh(new T.BoxGeometry(.42,.36,1),materials[0].clone(),size)
  hitches.material.vertexColors=false
  hitches.material.color.setHex(black)
  hitches.frustumCulled=false
  hitches.count=0
  dynamic.push(hitches)
  scene.add(hitches)
  const plates=new Map<string,T.InstancedMesh>()
  const local=new T.Matrix4()
  const folds=[]
  for(let i=-5;i<=5;i++) {
    const ridge=i%2===0?.09:0
    folds.push(new T.BoxGeometry(2.52+ridge,2.78+ridge,.14).translate(0,2.62,i*.13))
  }
  const bellows=new T.InstancedMesh(mergeGeometries(folds),new T.MeshStandardMaterial({color:0x303437}),size)
  for(const fold of folds) fold.dispose()
  bellows.frustumCulled=false
  bellows.count=0
  dynamic.push(bellows)
  scene.add(bellows)
  // One atlas per consist. Both sides of each coach share the same row.
  let signs:T.MeshStandardMaterial|undefined
  function coachSign(i:number) {
    if(!signs) {
      const canvas=document.createElement('canvas')
      canvas.width=512
      canvas.height=64*train.config.coaches.length
      const ctx=canvas.getContext('2d')!
      ctx.fillStyle='#ffedb0'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.fillStyle='#182945'
      ctx.textAlign='center'
      ctx.font='bold 39px sans-serif'
      train.config.coaches.forEach((kind,row)=>ctx.fillText(
        (classes[kind]??kind)+'   '+(231001+row),256,row*64+46,480))
      const map=new T.CanvasTexture(canvas)
      map.colorSpace=T.SRGBColorSpace
      map.anisotropy=4
      signs=new T.MeshStandardMaterial({map})
    }
    const geometry=new T.PlaneGeometry(4,.5)
    const uv=geometry.attributes.uv
    for(let j=0;j<uv.count;j++) uv.setY(j,1-(i-uv.getY(j))/train.config.coaches.length)
    return new T.InstancedMesh(geometry,signs,2)
  }
  function lettering(kind:string,matrix:T.Matrix4,index:number) {
    if(typeof document==='undefined') return
    const key=classes[kind]?kind+index:kind
    let plate=plates.get(key)
    if(!plate&&classes[kind]) plate=coachSign(index)
    if(!plate) {
      const canvas=document.createElement('canvas')
      canvas.width=768
      canvas.height=96
      const ctx=canvas.getContext('2d')!
      ctx.fillStyle='#f3eacb'
      ctx.fillRect(0,0,768,96)
      ctx.textAlign='center'
      ctx.font='bold 62px sans-serif'
      ctx.fillStyle='#172637'
      const label=kind.startsWith('L0')?'BHARAT MAGLEV':kind==='cab'||kind==='VB'?'VANDE BHARAT':kind.startsWith('WAP7')?'INDIAN RAILWAYS':
        kind==='WAG9'?'WAG-9':kind==='WDP4D'?'WDP-4D':kind.toUpperCase()
      ctx.fillText(label,384,71,735)
      const material=new T.MeshStandardMaterial({map:new T.CanvasTexture(canvas)})
      plate=new T.InstancedMesh(new T.PlaneGeometry(4,.5),material,size*2)
    }
    if(!plates.has(key)) {
      plate.frustumCulled=false
      plate.count=0
      scene.add(plate)
      dynamic.push(plate)
      plates.set(key,plate)
    }
    for(let side=-1;side<=1;side+=2) {
      local.makeRotationY(side*Math.PI/2)
      local.setPosition(side*(kind==='WDP4D'?1.17:1.666),kind.startsWith('WAP7')||kind==='WAG9'||kind==='WDP4D'?3:kind.startsWith('L0')?2:1.75,kind==='L0cab'?7:0)
      plate.setMatrixAt(plate.count++,local.premultiply(matrix))
    }
    plate.visible=true
    plate.instanceMatrix.needsUpdate=true
  }
  function car(i:number,p:T.Vector3,q:T.Quaternion,level:number,track?:(offset:number)=>{p:T.Vector3,q:T.Quaternion},force=0,spacing=23.54) {
    const {engine,second,coaches}=train.config
    const twin=engine==='WAG12B'
    const rear=twin ? i===1 : train.engine.cars && i===train.engine.cars-1
    const wagon=coaches[i-1-Number(twin)]
    const cab=!i||rear
    const kind=i>=train.cars.length-(train.banker==='paired'?2:0)?'WAG9':
      twin && i<2?'WAG12B':
      train.route[0].goods?(!i?(engine==='WAG9'?'WAG9High':engine):
        wagon==='slr'?'brakeVan':wagon==='flat'?(coaches[0]==='covered'?'coils':'stack'):wagon):
      engine==='Freight'?(!i?'WAG9':coaches[i-1]==='slr'?'brakeVan':'BOXN'):
      engine==='L0'?(cab?'L0cab':'L0'):
      engine==='E5'?(cab?'E5cab':'E5'):
      train.engine.cars?(cab?'cab':engine==='VBS'?'VBS':'VB'):
      !i?engine:i===1&&second?second:coaches[i-1-Number(!!second)]
    temp.position.copy(p)
    temp.quaternion.copy(q)
    if((engine.startsWith('VB')||engine==='L0')&&i<train.engine.cars!-1) {
      temp.translateZ(spacing/2)
      // Overlap the end mouldings through normal coupler slack and curves.
      temp.scale.z=Math.max(1,(spacing-22.6+.5)/1.44)
      temp.updateMatrix()
      bellows.visible=true
      bellows.setMatrixAt(bellows.count++,temp.matrix)
      bellows.instanceMatrix.needsUpdate=true
      temp.position.copy(p)
      temp.scale.z=1
    }
    if(rear) temp.rotateY(Math.PI)
    temp.updateMatrix()
    place(kind,level,temp.matrix)
    if(level===0&&!train.route[0].goods&&!['slr','Steam','BOXN','brakeVan'].includes(kind)) lettering(kind,temp.matrix,i-Number(!!second))
    if(engine==='L0') return
    temp.translateZ(11.55+T.MathUtils.clamp(force/800,-.18,.18))
    temp.updateMatrix()
    hitches.visible=true
    hitches.setMatrixAt(hitches.count++,temp.matrix)
    hitches.instanceMatrix.needsUpdate=true
    if(kind==='Steam') return
    const motor=kind.startsWith('WAG')||kind==='WDG4'||kind.startsWith('WAP7')||kind==='WDP4D'
    for(let offset=-8;offset<=8;offset+=16) {
      const point=track?.(offset)
      temp.position.copy(point?.p??p)
      temp.quaternion.copy(point?.q??q)
      if(!point) temp.translateZ(-offset)
      if(engine==='E5') temp.scale.x=.86
      temp.updateMatrix()
      place(kind==='WAG12B'?'truck':motor?'truck3':train.route[0].goods||kind==='BOXN'||kind==='brakeVan'||kind==='coal'?'truckFreight':'truck',level,temp.matrix)
      temp.scale.x=1
    }
  }
  function reset() {
    // Zero-count batches still enter Three's render and shadow lists.
    for(const mesh of dynamic) {
      mesh.count=0
      mesh.visible=false
    }
  }
  function prepare() {
    const p=new T.Vector3(),q=new T.Quaternion()
    for(let level=0;level<3;level++) {
      for(let i=0;i<size;i++) car(i,p,q,level)
      reset()
    }
  }
  return {car,prepare,install,materials:[...materials,hitches.material],reset}
}
