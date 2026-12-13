import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { previewTone } from "../components/audio";
import { reactMimo, speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { basket, fingers, letters, matches, poses, tracePath, traceScore, waveDetector } from "./garden";
import { GameCamera } from "./GameCamera";
import { completeRound } from "./island";
import { answer, gardenPool, pick, recent, shown, type Visit } from "./learning";
import "./garden.css";

export const miniGames = [
  ["letter_trace", "Letter Trace", "✍️"],
  ["count_drop", "Count & Drop", "🧺"],
  ["mimo_says", "Mimo Says", "👋"],
  ["show_fingers", "Show Me with Fingers", "🖐️"],
].map(([activityId, title, icon]) => ({
  activityId,
  title,
  icon,
  description: "",
  availability: "AVAILABLE" as const,
}));

const sounds =
  "ah buh kuh duh eh fff guh huh ih juh kuh lll mmm nnn oh puh kw ruh sss tuh uh vvv wuh ks yuh zzz".split(
    " ",
  );

const rewards = ["🎈", "🌈", "🐸", "🦄", "🐥", "🐵"];
const chime = () => {
  if (window.AudioContext) previewTone();
};

export function GardenGame({ id, home }: { id: string; home: () => void }) {
  const [settings] = useState(readSettings);
  const [round, next] = useState(0);
  const [won, win] = useState(false);
  const [done, finish] = useState(false);
  const locked = useRef(false);
  const says = id === "mimo_says";
  const pool = useMemo(() => gardenPool(id), [id]);
  const visit = useRef<Visit | undefined>(undefined);
  function drawItem(step:number) {
    const seen = recent(id);
    const level = step < 5 ? 1 : 2;
    const focus = letters(settings.weeklyFocus ?? "")[0];
    const first = id==="letter_trace" && !step && settings.weeklyFocus
      ? pool.filter(item => item.kind===focus && !seen.includes(item.key)) : [];
    const intro = says && seen.length<8 ? pool.filter(item=>item.kind===String(seen.length)) : [];
    return pick(first.length ? first : intro.length ? intro : pool,seen,level);
  }
  const [item,setItem] = useState(() => drawItem(0));
  useLayoutEffect(() => {
    if (visit.current?.signature !== item.key) visit.current = shown(id,item.key);
  },[item,id]);
  const pace = says ? Math.max(1300, 2800 - round * 100) : 2600;
  useEffect(() => {
    const timer = setTimeout(() => {
      finish(true);
      completeRound();
      speakMimo("Hooray! A sticker for you! Tap the house to go home.");
    }, 150000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!won || done) return;
    const timer = setTimeout(() => {
      locked.current = false;
      win(false);
      setItem(drawItem(round+1));
      next((r) => r + 1);
    }, pace);
    return () => clearTimeout(timer);
  }, [won, pace, done, round]);
  function cheer(message: string) {
    if (locked.current) return;
    locked.current = true;
    answer(visit.current,true);
    win(true);
    reactMimo("correct");
    speakMimo(message);
  }
  const props = { round, won, cheer, item, miss: () => answer(visit.current,false) };
  return (
    <section className="panel garden" data-still={settings.reducedMotion}>
      <header>
        <button aria-label="Home" onClick={home}>
          🏡
        </button>
        <strong>{miniGames.find((g) => g.activityId === id)?.title}</strong>
        <span>{done ? "🏆" : won ? rewards[round % rewards.length] : "🌱"}</span>
      </header>
      {done ? (
        <div className="garden-big">🎉 ⭐ 🎉</div>
      ) : id === "letter_trace" ? (
        <Trace {...props} letter={item.kind} />
      ) : id === "count_drop" ? (
        <Drop key={round} {...props} />
      ) : says ? (
        <Copy {...props} still={!!settings.reducedMotion} />
      ) : (
        <Count {...props} />
      )}
    </section>
  );
}

type Round = { item: ReturnType<typeof gardenPool>[number]; miss: () => void; round: number; won: boolean; cheer: (message: string) => void };

function Trace({ item, letter, won, cheer }: Round & { letter: string }) {
  const path = useMemo(() => tracePath(letter), [letter]);
  const [index, setIndex] = useState(0);
  const [cursor, point] = useState<number[]>();
  useLayoutEffect(() => {
    setIndex(0);
    point(undefined);
  }, [letter]);
  const sound = sounds[letter.toUpperCase().charCodeAt(0) - 65];
  useEffect(
    () => speakMimo(`${letter}. ${sound}. Like ${item.object}. Follow the star with your finger, or drag the mouse!`),
    [letter, sound, item],
  );
  function advance(n: number) {
    if (won || n <= index) return;
    if (!index || Math.floor(index / 6) !== Math.floor(n / 6)) chime();
    setIndex(n);
    if (n >= path.length) cheer(`${sound}! You made ${letter}!`);
  }
  function draw(x: number, y: number) {
    point([x, y]);
    advance(traceScore(path, index, x, y));
  }
  const goal = path[index];
  return (
    <>
      <GameCamera
        observe={(s) => {
          const tip = s.hands?.[0]?.[8];
          if (tip && !won) draw(50 + (0.5 - tip.x) * 150, 50 + (tip.y - 0.5) * 145);
          else point(undefined);
        }}
      />
      <span>{item.icon} {item.object}</span>
      <svg
        viewBox="0 0 100 100"
        className="garden-path"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const b = e.currentTarget.getBoundingClientRect();
          draw((100 * (e.clientX - b.left)) / b.width, (100 * (e.clientY - b.top)) / b.height);
        }}
        onPointerMove={(e) => {
          if (!e.buttons) return;
          const b = e.currentTarget.getBoundingClientRect();
          draw((100 * (e.clientX - b.left)) / b.width, (100 * (e.clientY - b.top)) / b.height);
        }}
      >
        {["#ccdae9", "#26b590"].map((color, i) => (
          <path
            key={color}
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            d={path
              .slice(0, i ? index : path.length)
              .map((p) => (p.lift ? "M" : "L") + p.x + " " + p.y)
              .join(" ")}
          />
        ))}
        {path.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={p.lift ? 4 : 1} fill={i < index ? "#26b590" : "white"} />
        ))}
        {cursor && <circle cx={cursor[0]} cy={cursor[1]} r="4" fill="#6854bd" opacity=".7" />}
        {path[index - 1] && (
          <text key={index} x={path[index - 1].x} y={path[index - 1].y - 4} fontSize="8">
            ✨
          </text>
        )}
        {goal && (
          <text className="garden-demo" x={goal.x} y={goal.y + 4} textAnchor="middle" fontSize="11">
            ⭐
          </text>
        )}
      </svg>
      <button
        className="garden-demo"
        aria-label="Help trace"
        onClick={() => advance(Math.min(path.length, index + 4))}
      >
        ☝️
      </button>
    </>
  );
}

function Drop({ item, round, won, cheer }: Round) {
  const { total, first } = basket(Number(item.kind)-1);
  const [used, setUsed] = useState<number[]>([]);
  const [drag, move] = useState<{ i: number; x: number; y: number }>();
  const dragged = useRef(false);
  const bin = useRef<HTMLDivElement>(null);
  const count = used.length;
  const limit = count < first ? first : total;
  useEffect(() => speakMimo(`Drag or tap ${first} toys into the basket!`), [first]);
  function drop(i: number) {
    if (won || used.includes(i)) return;
    const n = count + 1;
    setUsed([...used, i]);
    chime();
    if (n === total) cheer(n + "! You got them all!");
    else speakMimo(String(n) + (n === first ? "! Drop two more!" : ""));
  }
  return (
    <>
      <div className="garden-row">
        {Array.from({ length: limit }, (_, i) => (
          <button
            key={i}
            style={look(round,i)}
            disabled={used.includes(i)}
            aria-label={"Toy " + (i + 1)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragged.current = false;
              move({ i, x: 0, y: 0 });
            }}
            onPointerMove={(e) => {
              if (drag?.i !== i) return;
              const b = e.currentTarget.getBoundingClientRect();
              move({ i, x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2 });
            }}
            onPointerCancel={() => move(undefined)}
            onPointerUp={(e) => {
              dragged.current = !!drag && Math.hypot(drag.x, drag.y) > 40;
              move(undefined);
              const b = bin.current!.getBoundingClientRect();
              if (
                e.clientX > b.left - 40 &&
                e.clientX < b.right + 40 &&
                e.clientY > b.top - 40 &&
                e.clientY < b.bottom + 40
              )
                drop(i);
            }}
            onClick={(e) => {
              if (!e.detail || !dragged.current) drop(i);
            }}
          >
            <span
              style={
                drag?.i === i ? { transform: `translate(${drag.x}px,${drag.y}px)`, zIndex: 2 } : undefined
              }
            >
              {used.includes(i) ? "✨" : item.icon}
            </span>
          </button>
        ))}
      </div>
      <div className="garden-bin" ref={bin}>
        {won ? "🎉" : <span className="garden-demo">👇</span>} 🧺 {count}
      </div>
    </>
  );
}

function Copy({ item, round, won, cheer, still }: Round & { still: boolean }) {
  const [name, icon, words] = poses[Number(item.kind)];
  const wave = useMemo(() => (name === "wave" ? waveDetector() : undefined), [name]);
  const start = useRef<number | undefined>(undefined);
  const last = useRef(0);
  const companion = document.querySelector(".companion");
  useEffect(() => {
    start.current = undefined;
    const cue = [`Show the ${item.object} ${words}`, `Do ${words} for the ${item.object}`,
      `The ${item.object} wants to see ${words}`][round%3];
    speakMimo(`Mimo says, ${cue}! Or tap my picture.`);
  }, [words,item,round]);
  const hit = () => cheer("You did it!");
  return (
    <>
      <GameCamera
        model={name === "smile" ? "face" : "hands"}
        observe={(s, t) => {
          if (won) return;
          if (wave) {
            if (wave(s, t)) hit();
            return;
          }
          if (t - last.current > 300) start.current = undefined;
          last.current = t;
          if (!matches(s, name)) start.current = undefined;
          else if (t - (start.current ??= t) > 180) hit();
        }}
      />
      {companion &&
        createPortal(
          <span className="garden-hand" data-still={still}>
            {icon}
          </span>,
          companion,
        )}
      <button className="garden-big" aria-label={words} onClick={hit}>
        <span className={won ? "garden-spin" : "garden-demo"}>
          {won ? rewards[round % rewards.length] : item.icon + icon}
        </span>
      </button>
    </>
  );
}

function look(round:number,i:number) {
  return {background:["#fff1bc","#d4f5ff","#ffdfe9"][(round+i)%3],borderRadius:"30%",
    transform:`translateY(${(i+round)%3*6-6}px) scale(${0.85+((i+round)%3)*0.07})`};
}

function Count({ item, miss, round, won, cheer }: Round) {
  const target = Number(item.kind);
  const [seen, show] = useState<number>();
  const since = useRef(0);
  const last = useRef(0);
  useLayoutEffect(() => {
    show(undefined);
    since.current = 0;
  }, [round]);
  useEffect(
    () =>
      speakMimo(
        "How many? Show me with your fingers, or tap the number!" +
          (target === 0 ? " None! Make a fist!" : ""),
      ),
    [target,round],
  );
  function answer(n: number) {
    if (n === target) cheer(n + "! Great counting!");
    else {
      miss();
      chime();
      speakMimo(
        "Let's count together! " +
          Array.from({ length: target }, (_, i) => i + 1).join(", ") +
          (target ? "" : "Zero!"),
      );
    }
  }
  return (
    <>
      <GameCamera
        observe={(s, t) => {
          const n = fingers(s);
          if (won) return;
          if (t - last.current > 300) since.current = t;
          last.current = t;
          if (n !== seen) {
            show(n);
            since.current = t;
          } else if (n === target && t - since.current >= 320) answer(n);
        }}
      />
      <div className="garden-objects">
        {Array.from({ length: target }, (_, i) => (
          <span key={i} style={look(round,i)}>{item.icon}</span>
        ))}
      </div>
      {won ? (
        <div className="garden-big">⭐ {target}</div>
      ) : (
        <>
          <div className="garden-demo">🖐️ {seen ?? "?"}</div>
          <div className="garden-row">
            {Array.from({ length: round < 5 && target<=5 ? 6 : 11 }, (_, i) => (
              <button key={i} onClick={() => answer(i)}>
                {i}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
