import { useCallback, useEffect, useRef, useState } from "react";
import { speakMimo, quietMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { GameCamera } from "./GameCamera";
import { completeRound } from "./island";
import { BuildStory } from "./BuildStory";
import "./detail.css";

export const detailGames = [
  ["spot_difference", "Spot the Difference", "🔎"],
  ["odd_one", "Odd One Out", "🦒"],
  ["build_story", "Build-a-Story", "📚"],
].map(([activityId, title, icon]) => ({ activityId, title, icon, description: "", availability: "AVAILABLE" as const }));

const sets = [
  ["🍎🍐🍌🥕", "The carrot is a vegetable. The others are fruits!"],
  ["🐄🐈🐕🐟", "The fish has fins. The others have paws or hooves!"],
  ["🚕🚒🚌⛵", "The boat floats. The others drive on roads!"],
  ["🧦👟👢🧢", "The cap goes on your head. The others go on your feet!"],
  ["🎸🎹🎺🧸", "The teddy is for cuddling. The others make music!"],
  ["🐦🦆🦉🐘", "The elephant has a trunk. The others have beaks!"],
  ["🍇🍓🍉🚂", "The train runs on tracks. The others are juicy fruit!"],
  ["🐝🦋🐞🐇", "The rabbit hops on four feet. The insects have six!"],
  ["🌷🌻🌹🌵", "The cactus has prickles all over. The others are flowers!"],
  ["🥁🔔🎻🍕", "Pizza is for eating. The others are for making sounds!"],
  ["🚲🚗🚚✈", "The plane flies high. The others stay on the ground!"],
  ["🐳🐙🐬🐓", "The rooster lives on land. The others live in the sea!"],
];

function Odd({ index, next }: { index: number; next: () => void }) {
  const [items, why] = sets[index];
  const [odd] = useState(() => Math.floor(Math.random() * 4));
  const [hint, help] = useState(false);
  const [won, win] = useState(false);
  const cards = [...items];
  cards.splice(odd, 0, cards.pop()!);
  useEffect(() => {
    if (!won) { speakMimo("Which one is different? Tap it!"); return; }
    speakMimo(why);
    const timer = setTimeout(next, 6500);
    return () => clearTimeout(timer);
  }, [won, why, next]);
  return <div className="detail-options">{cards.map((icon, i) =>
    <button key={i} className={hint && i === odd ? "spark" : ""} disabled={won} onClick={() => {
      help(true);
      if (i === odd) win(true);
      else speakMimo("Try the shiny one!");
    }}>{icon}{won && i === odd && "⭐"}</button>)}</div>;
}

// Two aligned panels share the same six hit regions, including unchanged scenery.
const scenes = [
  ["☀️🌤️", "🎈🪁", "🌳", "🚙🚗", "🚕", "🐕🐈"],
  ["🌈", "☁️🌧️", "🏔️🌋", "🚃", "🚂🚆", "🌷🌻"],
  ["🦋🐝", "☀️", "🎈🎏", "🏡🏫", "🏥", "🚲🛵"],
  ["🌴🌲", "🌈", "🪁🎈", "🚒", "🚗🚙", "🚌🚐"],
  ["🌤️☀️", "🐦🦜", "🌲", "🚂🚆", "🚃", "🌳🌵"],
  ["🌙", "⭐🌟", "🦉🦇", "🏰🏠", "⛲", "🚕🚓"],
];

function Skyline({ town }: { town: boolean }) {
  return <svg viewBox="0 0 600 400" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#6793ad" d="M0 246L130 113L227 209L367 99L580 235L600 215V260H0Z"/>
    <path fill="#fffcf1" d="M80 164L130 113L175 158L140 148L123 164L111 150Z M310 144L367 99L445 149L392 138L371 155L350 136Z"/>
    <path fill="#85c782" d="M0 208Q150 132 300 227Q432 141 600 207V265H0Z"/>
    {Array.from({ length: 10 }, (_, i) => <g key={i} transform={"translate(" + (i*62) + " " + (220 - i%3*14) + ")"}>
      {town ? <>
        <rect width="56" height="76" fill={["#ffc45c","#e38781","#78c7d4"][i%3]}/>
        <path d="M-3 0L28 -24L59 0Z" fill="#56578b"/>
        <path d="M10 12h12v16H10Z M34 12h12v16H34Z" fill="#fffaba"/>
      </> : <>
        <rect x="22" y="8" width="8" height="42" fill="#945d45"/>
        <circle cx="26" cy="5" r="23" fill={i%2 ? "#269c80" : "#59b664"}/>
      </>}
    </g>)}
  </svg>;
}

function Spot({ index, next }: { index: number; next: () => void }) {
  const board = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  const hold = useRef({ target: -1, since: 0, last: 0 });
  const [found, mark] = useState<number[]>([]);
  const [hint, help] = useState(false);
  const scene = scenes[index].map(pair => Array.from(pair.replaceAll("\ufe0f", "")));
  const won = found.length === 4;
  useEffect(() => {
    if (!won) { speakMimo("Look at both pictures. Tap or point at what changed!"); return; }
    const timer = setTimeout(() => {
      mark([]);
      hold.current.target = -1;
      next();
    }, 2200);
    return () => clearTimeout(timer);
  }, [won, next]);
  function pick(i: number) {
    if (won || found.includes(i)) return;
    if (!scene[i][1]) { help(true); speakMimo("Look at the shiny spot!"); return; }
    mark([...found, i]);
    help(false);
    speakMimo(found.length === 3 ? "You found them all!" : "You spotted it!");
  }
  const glow = scene.findIndex((pair,i) => pair[1] && !found.includes(i));
  return <>
    <GameCamera observe={(sample, time) => {
      const tip = sample.hands?.[0]?.[8];
      const dot = cursor.current;
      if (!dot || !board.current) return;
      dot.hidden = !tip;
      if (!tip) { hold.current.target = -1; return; }
      const x = .5 + (.5 - tip.x) * 1.55, y = .5 + (tip.y - .5) * 1.6;
      dot.style.left = x * 100 + "%";
      dot.style.top = y * 100 + "%";
      const target = x >= 0 && x < 1 && y >= 0 && y < 1 ? Math.floor(x * 6) % 3 + Math.floor(y * 2) * 3 : -1;
      const h = hold.current;
      if (target !== h.target || time - h.last > 300) hold.current = { target, since: time, last: time };
      else {
        h.last = time;
        if (target >= 0 && time - h.since > 700) { pick(target); h.since = Infinity; }
      }
    }} />
    <div className="detail-pair" ref={board}>
      {[0,1].map(side => <div key={side} className={"detail-scene scene-" + index % 3}>
        <Skyline town={index % 3 === 2} />
        {scene.map((pair,i) => <button key={i} className={found.includes(i) ? "found" : hint && glow === i ? "spark" : ""}
          onClick={() => pick(i)}>{pair[side] ?? pair[0]}</button>)}
      </div>)}
      <span hidden ref={cursor}>👆</span>
    </div>
    <div>{"⭐".repeat(found.length)}{"☆".repeat(4-found.length)}</div>
  </>;
}

export function DetailGame({ id, home }: { id: string; home: () => void }) {
  const [index, advance] = useState(0);
  const odd = id === "odd_one";
  const done = index === (odd ? sets.length : scenes.length);
  useEffect(() => {
    if (done) { completeRound(); speakMimo("Hooray Jaitra! A sticker for you!"); }
    return quietMimo;
  }, [done]);
  const next = useCallback(() => advance(i => i + 1), []);
  const Game = odd ? Odd : Spot;
  return <section className="panel detail" data-still={readSettings().reducedMotion}>
    <header><button aria-label="Home" onClick={home}>🏝️</button>
      {detailGames.find(g => g.activityId === id)?.title}
      <span className="detail-demo">👆</span></header>
    {id === "build_story" ? <BuildStory /> : done ?
      <button aria-label="Again" onClick={() => advance(0)}>🌟 🔄</button> :
      <Game key={odd ? index : id} index={index} next={next} />}
  </section>;
}
