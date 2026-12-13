import { useEffect, useRef, useState, type PointerEvent } from "react";
import { reactMimo, speakMimo } from "../components/mimo";
import { peopleRequest } from "../identity/people";
import { completeRound } from "./island";
import { Matching } from "./Matching";
import "./desk.css";

export const deskGames = [
  ["key_hunt","Keyboard Letter Hunt","⌨️"],
  ["type_name","Type My Name","🔠"],
  ["shape_sorter","Shape Sorter","🔷"],
  ["next_item","What Comes Next?","🔮"],
  ["set_clock","Set the Clock","🕞"],
  ["mouse_maze","Mouse Maze","🚗"],
  ["jigsaw","Jigsaw","🧩"],
  ["day_order","My Day in Order","🌄"],
].map(([activityId, title, icon]) => ({ activityId, title, icon, description: "", availability: "AVAILABLE" as const }));

export type Puzzle = { id: string; index: number; solved: () => void };

export function usePrompt(prompt: string) {
  useEffect(() => { speakMimo(prompt); }, [prompt]);
  return <button className="desk-cue" onClick={() => speakMimo(prompt)}>🔊 {prompt}</button>;
}

function Letters({ id, index, solved, names }: Puzzle & { names: string[] }) {
  const [step, advance] = useState(0);
  const [hint, help] = useState(false);
  const hunt = id === "key_hunt";
  const words = ["JAITRA", ...names, "CAT", "SUN", "CAR", "DOG", "BUS"];
  // Each puzzle mounts with a fresh key. Late profile results apply to the next word.
  const [word] = useState(() => hunt ? "JAMBOXQUICKFRESHPLZNTVGYWD"[index % 26] : words[index % words.length]);
  const target = word[step];
  const cue = usePrompt((!hunt && !step ? "Spell " + word + ". " : "") + "Find the letter " + target + ".");
  function press(key: string) {
    if (key !== target) {
      help(true);
      speakMimo("Look for the glowing letter " + target);
    } else if (step + 1 === word.length) { help(true); solved(); }
    else { advance(step + 1); help(false); }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!e.repeat && !e.ctrlKey && !e.altKey && /^[a-z]$/i.test(e.key)) press(e.key.toUpperCase());
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return <>{cue}<div className="desk-word">{[...word].map((letter,i) =>
    <b key={i} className={i < step ? "placed" : i === step ? "lit" : ""}>{letter}</b>)}</div>
    {["QWERTYUIOP","ASDFGHJKL","ZXCVBNM"].map(row => <div className="desk-row" key={row}>
      {[...row].map(key => <button key={key} className={key === target && (hint || !hunt) ? "lit" : ""}
        onClick={() => press(key)}>{key}</button>)}</div>)}</>;
}

const roads = [
  ["...#...", "##.#.#.", "...#.#.", ".###.##", "......."],
  [".#.....", ".#.###.", "...#...", "##.#.#.", "...#.#."],
  [".....#.", ".###.#.", "...#...", "##.###.", "...#..."],
];

function Maze({ index, solved }: Puzzle) {
  const grid = roads[index % roads.length].join("");
  const [car, drive] = useState(0);
  const cue = usePrompt("Follow the road. Take Mimo home!");
  function move(to: number) {
    const distance = Math.abs(to % 7 - car % 7) + Math.abs(Math.floor(to / 7) - Math.floor(car / 7));
    if (distance !== 1 || grid[to] !== ".") return;
    drive(to);
    if (to === grid.length - 1) solved();
  }
  useEffect(() => {
    const steps: Record<string,number> = { ArrowLeft:-1, ArrowRight:1, ArrowDown:7, ArrowUp:-7 };
    function key(e: KeyboardEvent) {
      if (steps[e.key]) { e.preventDefault(); move(car + steps[e.key]); }
    }
    window.addEventListener("keydown",key);
    return () => window.removeEventListener("keydown",key);
  });
  return <>{cue}<div className="desk-road" onPointerMove={e => {
    const cell = document.elementFromPoint(e.clientX,e.clientY)?.closest("button");
    if (cell?.dataset.cell) move(Number(cell.dataset.cell));
  }}>{[...grid].map((c,i) => c === "#" ? <span key={i}>🌳</span> :
    <button key={i} data-cell={i} aria-label={"Road " + i} onClick={() => move(i)}>
      {i === car ? "🚗" : i === 34 ? "🏡" : "·"}</button>)}</div></>;
}

function Clock({index, solved}: Puzzle) {
  const hour = (index * 5 + 2) % 12 + 1, half = index % 2;
  const [short, setShort] = useState(12), [long, setLong] = useState(12);
  const [hand, select] = useState("short");
  const [preview, rotate] = useState<number>();
  const goal = half ? 6 : 12;
  const cue = usePrompt("Make " + (half ? "half past " + hour : hour + " o'clock") +
    (hand === "short" ? ". Pink hand to " + hour : ". Blue hand to " + goal));
  function point(n: number) {
    const h = hand === "short" ? n : short, m = hand === "long" ? n : long;
    setShort(h); setLong(m);
    if (h === hour && m === goal) solved();
    else select(h === hour ? "long" : "short");
  }
  function angle(e:PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX-r.left-r.width/2, y = e.clientY-r.top-r.height/2;
    if (Math.hypot(x,y) > r.width*.1 && e.currentTarget.hasPointerCapture(e.pointerId))
      return Math.atan2(x,-y)*180/Math.PI;
  }
  return <>{cue}<div className="desk-dial" onPointerMove={e=>rotate(angle(e))}
    onPointerCancel={()=>rotate(undefined)} onPointerUp={e => {
    const degrees = angle(e);
    rotate(undefined);
    if (preview !== undefined && degrees !== undefined)
      point((Math.round(degrees/30)+12)%12 || 12);
  }}>
    {Array.from({length:12},(_,i) => <button key={i} style={{left: 50+41*Math.sin(i*Math.PI/6)+"%", top:50-41*Math.cos(i*Math.PI/6)+"%"}}
      onClick={() => point(i || 12)}>{i || 12}</button>)}
    {["long","short"].map(kind => <button key={kind} aria-label={kind+" hand"} aria-pressed={hand===kind}
      className={kind} style={{transform:"rotate("+ (kind===hand && preview!==undefined ? preview :
        kind==="short" ? short*30+long%12*2.5 : long*30)+"deg)"}}
      onClick={() => select(kind)} onPointerDown={e => {
        select(kind); e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
      }}/>)}
  </div></>;
}

export function DeskGame({id, home}: {id:string; home:()=>void}) {
  const [index, next] = useState(0);
  const [names, save] = useState<string[]>([]);
  const [done, finish] = useState(false);
  const [won, celebrate] = useState(false);
  const [start, restart] = useState(Date.now);
  const locked = useRef(false);
  useEffect(() => {
    if (id === "type_name") void peopleRequest("get").then(data => {
      if (Array.isArray(data)) save([...new Set(data.map(p => String(p.name ?? "").toUpperCase().replace(/[^A-Z]/g,""))
        .filter(name => name && name !== "JAITRA"))]);
    }).catch(() => {});
  }, [id]);
  useEffect(() => {
    if (!won) return;
    const timer = setTimeout(() => {
      locked.current = false;
      next(i => i+1); celebrate(false);
    }, 950);
    return () => clearTimeout(timer);
  }, [won]);
  function solved() {
    if (locked.current) return;
    locked.current = true;
    reactMimo("correct");
    if (Date.now()-start >= 120000) {
      finish(true); completeRound(); speakMimo("You did it! A sticker for you!");
    } else { celebrate(true); speakMimo("Well done!"); }
  }
  const props = { id, index, solved };
  return <section className="panel desk-game">
    <div className="game-toolbar"><button className="back-button" onClick={home}>← 🏝️ Home</button>
      <strong>{deskGames.find(g => g.activityId===id)?.title}</strong><span>⭐ {index + Number(won || done)}</span></div>
    {done ? <button className="desk-cue" onClick={() => {
      locked.current=false; restart(Date.now()); next(i=>i+1); finish(false);
    }}>🌟 Play again ↻</button> :
    <div key={index} className={won ? "desk-win" : ""} inert={won}>
      {id==="key_hunt" || id==="type_name" ? <Letters {...props} names={names}/> :
        id==="mouse_maze" ? <Maze {...props}/> : id==="set_clock" ? <Clock {...props}/> : <Matching {...props}/>}
    </div>}
  </section>;
}
