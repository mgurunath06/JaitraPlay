import { useState, type PointerEvent } from "react";
import { speakMimo } from "../components/mimo";
import { usePrompt, type Puzzle } from "./DeskGame";

const patterns = [
  ["🔴","🔵","🟡"], ["▲","●","■"], ["🚗","🚙","🚕"], ["🚂","🚃","🚋"],
];
const day = [
  ["🌅","Wake up"], ["🥣","Eat breakfast"], ["🎒","Go to school"],
  ["⚽","Play after school"], ["🌙","Go to bed"],
];

// Crop the same vector scene at the tile boundaries, including the faint guide.
function Scene({piece, cols, rows, subject}: {piece:number; cols:number; rows:number; subject:number}) {
  const w = 360/cols, h = 240/rows;
  return <svg width="100%" height="100%" viewBox={[piece%cols*w, Math.floor(piece/cols)*h,w,h].join(" ")} preserveAspectRatio="none">
    <rect width="360" height="240" fill="#90e4fa"/>
    <circle cx="49" cy="39" r="32" fill="#ffcf41"/>
    <path d="M0 131 Q80 34 200 123 Q285 46 360 83 V240 H0" fill="#7dcc69"/>
    <path d="M0 192 L360 162 V240 H0" fill="#465172"/>
    <path d="M0 230 L360 204" stroke="white" strokeWidth="7" strokeDasharray="43 24"/>
    {subject === 2 ? <g fill="#ff983e">
      <path d="M62 130 L55 7 L148 59 H218 L307 12 L296 139Z"/>
      <ellipse cx="180" cy="130" rx="126" ry="96"/>
      {[125,235].map(x => <circle key={x} cx={x} cy="111" r="16" fill="#352753"/>)}
      <ellipse cx="180" cy="170" rx="65" ry="40" fill="#fff3cf"/>
      <path d="M157 148 H203 L180 172Z" fill="#773558"/>
      <path d="M145 180 Q180 205 215 180" stroke="#773558" fill="none" strokeWidth="6"/>
    </g> : <>
      {subject === 0 ? <path d="M20 169 V112 L85 100 L125 37 H229 L275 99 Q344 100 339 169Z" fill="#ef455a"/> :
        <path d="M22 171 V31 H167 V89 H260 V33 H295 V89 H328 V171Z" fill="#6054cf"/>}
      <path d={subject === 0 ? "M108 96 L139 51 H217 L251 96Z" : "M40 47 H142 V101 H40Z"} fill="#fffbdb"/>
      <rect x="24" y="144" width="314" height="23" rx="10" fill="#ffbf32"/>
      {(subject === 0 ? [92,265] : [76,176,276]).map(x =>
        <circle key={x} cx={x} cy="173" r="26" stroke="#252945" strokeWidth="15" fill="#fff"/> )}
    </>}
  </svg>;
}

export function Matching({id,index,solved}: Puzzle) {
  const [filled, fill] = useState<number[]>([]);
  const [picked, pick] = useState<number>();
  const [drag, track] = useState<{piece:number;x:number;y:number}>();
  const puzzle = id === "jigsaw", routine = id === "day_order", pattern = id === "next_item";
  const [cols,rows] = [[2,2],[3,2],[4,2],[3,3],[4,3]][index%5];
  const icons = pattern ? patterns[index%4] : routine ? day.map(d=>d[0]) : ["●","▲","■","★","◆"].slice(0,3+index%3);
  const count = puzzle ? cols*rows : icons.length;
  const pieces = Array.from({length:count},(_,i)=>i);
  const cycle = [[0,1],[0,0,1],[0,1,2],[2,1,1,0]][Math.floor(index/4)%4];
  const sequence = [...cycle,...cycle].map(i => (i+Math.floor(index/16))%3);
  const answer = sequence.pop()!;
  const prompt = routine ? day[Math.min(filled.length,day.length-1)][1] + ". Put it on the next star." :
    puzzle ? "Build the " + ["car","train","cat"][index%3] + ". Match the little pictures." :
    pattern ? "What comes next? Put it on the star." : "Put each shape in its shadow.";
  const cue = usePrompt(prompt);
  function tile(i:number) {
    return puzzle ? <Scene piece={i} cols={cols} rows={rows} subject={index%3}/> :
      <span style={{color:["#df3554","#2167bc","#088573","#cc7200","#8636aa"][i]}}>{icons[i]}</span>;
  }
  function place(piece:number|undefined, slot:number) {
    if (piece===undefined || filled.includes(slot)) return;
    if (piece !== (pattern ? answer : slot) || (routine && slot !== filled.length)) {
      speakMimo("Let's try together. " + prompt);
      return;
    }
    fill([...filled,slot]); pick(undefined);
    if (pattern || filled.length+1===count) solved();
  }
  function drop(e:PointerEvent<HTMLButtonElement>,piece:number) {
    track(undefined);
    const target = document.elementFromPoint?.(e.clientX,e.clientY)?.closest<HTMLElement>("[data-hole]");
    if (target) place(piece, Number(target.dataset.hole));
  }
  const style = puzzle ? {gridTemplateColumns:"repeat("+cols+",1fr)"} : undefined;
  return <>{cue}<div className={puzzle ? "desk-pair" : ""}>
    <div className={puzzle ? "desk-picture" : "desk-row"} style={style}>
      {pattern && sequence.map((n,i)=><div className="desk-symbol" key={i}>{tile(n)}</div>)}
      {(pattern ? [0] : pieces).map(i => <button key={i} data-hole={i} aria-label={"Space "+(i+1)}
        className={filled.includes(i) ? "placed" : "hole"} onClick={()=>place(picked,i)}>
        {filled.includes(i) ? tile(pattern ? answer : i) : routine || pattern ? (i===filled.length ? "⭐" : i+1) : tile(i)}
      </button>)}
    </div>
    <div className={puzzle ? "desk-picture tray" : "desk-row"} style={style}>
      {pieces.map(n => (count-1-n+index)%count).map(i => <button key={i} aria-label={"Piece "+(i+1)}
        disabled={!pattern && filled.includes(i)} className={picked===i ? "lit" : ""}
        onClick={e=>{if (!e.detail) pick(i);}} onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId); pick(i);
        }} onPointerMove={e=>{
          if (e.currentTarget.hasPointerCapture(e.pointerId)) track({piece:i,x:e.clientX,y:e.clientY});
        }} onPointerUp={e=>drop(e,i)} onPointerCancel={()=>track(undefined)}>{tile(i)}</button>)}
    </div>
    {drag && <div className="desk-ghost" style={{left:drag.x,top:drag.y}}>{tile(drag.piece)}</div>}
  </div></>;
}
