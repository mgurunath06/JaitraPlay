import { useEffect, useRef, useState } from "react";
import { reactMimo, speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { GameCamera } from "./GameCamera";
import { completeRound } from "./island";
import { edge, focusPair, movement, shapeScore } from "./motion";
import "./move.css";

export const moveGames = [
  ["balloon_pop","Balloon Pop","🎈"],
  ["freeze_dance","Freeze Dance","🪩"],
  ["number_hop","Number Hop","🐸"],
  ["make_shape","Make the Shape","🌟"],
].map(([activityId,title,icon]) => ({activityId,title,icon,description:"",
  requiresRoomMode: activityId !== "balloon_pop", availability:"AVAILABLE" as const}));

function demo(circle: boolean) {
  return <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true">
    <g stroke="#334578" strokeWidth="12" fill="none" strokeLinecap="round">
      <path d="M100 85V135 M60 184L100 135L140 184"/>
      <path className="arms" d={circle ? "M100 88 C24 85 40 14 100 14 S176 85 100 88" : "M12 48L100 88L188 48"}/>
    </g>
    <text x="100" y="74" textAnchor="middle" fontSize="44">😊</text>
  </svg>;
}

export function MoveGame({id,home}: {id:string; home:()=>void}) {
  const [settings] = useState(readSettings);
  const [second,tick] = useState(0);
  const [won,win] = useState(false);
  const [popped,pop] = useState<number[]>([]);
  const [track] = useState(movement);
  const [enter] = useState(edge);
  const lastCell = useRef(0);
  const pointer = useRef<HTMLSpanElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const still = useRef(0);
  const balloon = id==="balloon_pop", dance = id==="freeze_dance", hop = id==="number_hop";
  const done = second>=144, round = Math.floor(second/12), freeze = dance && second%12>=8;
  const circle = round%2===0;
  const target = [1,2,2,1,2,1][round%6];
  const number = round%5+1;
  const pair = focusPair(settings.weeklyFocus ?? "",round);
  const balloons = ["🐝","🐳","🌸","🐞","🦋","🐣"];
  balloons[round%3] = pair[0];
  balloons[5-round%3] = pair[1];
  const prompt = done ? "Hooray! A sticker for you! Tap home." :
    balloon ? "Point or tap to pop the balloons!" :
    dance ? freeze ? "Freeze like a statue!" : "Dance with me!" :
    hop ? "Hop to "+number+"!" : circle ? "Round arms above your head. Make a circle!" : "Stretch your arms out like a star!";
  function tone(hz:number) {
    const ctx = audio.current;
    if (!ctx) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.value = .085*(settings.volumeCap ?? .7);
    gain.gain.exponentialRampToValueAtTime(.00001,ctx.currentTime+.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime+.23);
  }
  useEffect(() => {
    if (done) { completeRound(); reactMimo("correct"); return; }
    if (window.AudioContext) audio.current = new AudioContext();
    const timer = window.setInterval(()=>tick(s=>s+1),1000);
    return () => { clearInterval(timer); void audio.current?.close(); audio.current=null; };
  },[done]);
  useEffect(() => {
    speakMimo(!balloon && !second ? "Step back. Make space! "+prompt : prompt);
  },[prompt]);
  useEffect(() => {
    win(false); still.current=0;
    if (balloon) pop([]);
    if (!dance || freeze || done) return;
    let beat=0;
    const melody = [262,330,392,523,440,392,330,294];
    const timer = window.setInterval(()=>{
      if (beat<24) tone(melody[beat++%8]);
    },320);
    return ()=>clearInterval(timer);
  },[round,freeze]);
  function play(index:number) {
    if (done || won) return;
    void audio.current?.resume();
    if (balloon) {
      if (popped.includes(index)) return;
      const label = balloons[index-1];
      if (pair.includes(label)) speakMimo(label);
      pop([...popped,index]);
    } else if (hop && index!==target) {
      tone(220); speakMimo("Let's try "+number+" together!"); return;
    }
    if (hop) speakMimo("Great hop! Back to the middle.");
    if (!freeze) tone(460+index*60);
    reactMimo("correct");
    if (!balloon || popped.length===5) win(true);
  }
  useEffect(()=>{
    if (!balloon || !won) return;
    const timer = window.setTimeout(()=>{ pop([]); win(false); },950);
    return ()=>clearTimeout(timer);
  },[balloon,won]);
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if (e.repeat || e.altKey || e.ctrlKey) return;
      const n = e.key==="ArrowLeft" ? 1 : e.key==="ArrowRight" ? 2 :
        e.key===" " && !(e.target instanceof HTMLButtonElement) ? 1 : Number(e.key);
      if (n>=1 && n<=(balloon ? 6 : hop ? 2 : 1)) { e.preventDefault(); play(n); }
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  });
  useEffect(()=>{
    if (balloon) return;
    const previous = document.documentElement.dataset.mode;
    document.documentElement.dataset.mode="room";
    return ()=>{ document.documentElement.dataset.mode=previous ?? "desk"; };
  },[balloon]);
  return <section className="panel move-game" data-still={settings.reducedMotion}>
    <header><button aria-label="Home" onClick={home}>🏝️</button>
      <button onClick={()=>{ void audio.current?.resume(); speakMimo(prompt); }}>{balloon ? "☝️🎈" : "🔊"} {prompt}</button>
      {!done && <GameCamera model={balloon ? "hands":"pose"} observe={(s,t)=>{
        if (balloon) {
          const tip=s.hands?.[0]?.[8];
          const x=tip ? (1-tip.x-.12)/.76 : -1, y=tip ? (tip.y-.1)/.75 : -1;
          if (pointer.current) Object.assign(pointer.current.style,{left:x*100+"%",top:y*100+"%"});
          const field = pointer.current?.parentElement;
          const cell = field && x>=0 && x<1 && y>=0 && y<1
            ? Array.from(field.querySelectorAll("button")).findIndex(b =>
              Math.hypot((x*field.clientWidth-b.offsetLeft)/b.offsetWidth-.5,
                (y*field.clientHeight-b.offsetTop)/b.offsetHeight-.5) < .62)+1
            : 0;
          if (cell && cell!==lastCell.current) play(cell);
          lastCell.current=cell;
          return;
        }
        const pose=s.pose ?? [];
        const event=track(pose,t);
        if (hop && event?.hop) play(event.hop);
        if (dance && event) {
          if (event.moving) still.current=0;
          else if (!still.current) still.current=t;
          if (freeze ? still.current && t-still.current>550 : event.moving) play(1);
        }
        if (!hop && !dance && enter(shapeScore(pose,circle)>=.8 ? 1:0,t)) play(1);
      }}/>}
    </header>
    {done ? <button className="move-finale" onClick={home}>🎉 ⭐ 🏝️</button> :
      <div className="move-stage">
        {balloon ? <div className="pop-field">{balloons.map((label,i)=>
          <button key={i} aria-label={"Balloon "+(i+1)} disabled={popped.includes(i+1)}
            onClick={()=>play(i+1)}>{popped.includes(i+1) ? "✨":label}</button>)}
          <span ref={pointer}>☝️</span></div> :
        hop ? [1,2].map(side=><button key={side} className={side===target ? "hop-target":""}
          onClick={()=>play(side)}>{side===target ? number : number%5+1}
          <small>{side===target && "🐸"}</small></button>) :
        <button className={dance && !freeze ? "groove":""} onClick={()=>play(1)}>
          {dance ? freeze ? "❄️🧍" : "🎶🕺" : demo(circle)}</button>}
        {won && <strong>✨⭐✨</strong>}
      </div>}
  </section>;
}
