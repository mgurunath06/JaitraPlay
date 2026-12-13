import { useEffect, useRef, useState } from "react";
import { GameCamera } from "../states/GameCamera";
import { speakMimo } from "../components/mimo";
import { completeRound } from "../states/island";
import { colours } from "./Book";
import { gesture, padKey, pads, slot, sound, steps, tickMs } from "./music";

export function Pads() {
  const [lit, light] = useState(-1),
    [beat, setBeat] = useState(-1),
    [target, hint] = useState(-1);
  const [mode, setMode] = useState<"free" | "copy" | "loop">("free");
  const off = useRef(0),
    last = useRef(-1),
    sequence = useRef<number[]>([]),
    hits = useRef<Set<number>[]>([]);
  function play(i: number) {
    sound(i);
    light(i);
    clearTimeout(off.current);
    off.current = window.setTimeout(() => light(-1), 300);
  }
  function strike(i: number) {
    play(i);
    if (mode === "loop" && beat >= 0 && beat < steps) hits.current[beat].add(i);
    if (mode === "copy" && target === i) {
      sequence.current.shift();
      hint(sequence.current[0] ?? -1);
      if (!sequence.current.length) {
        completeRound();
        speakMimo("You did it!");
        setMode("free");
      }
    }
  }
  useEffect(() => {
    speakMimo("Tap a sound, point up, or clap!");
    return () => clearTimeout(off.current);
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const i = padKey(e.key);
      if (i >= 0 && !e.repeat) strike(i);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    setBeat(-1);
    hint(-1);
    if (mode === "free") return;
    if (mode === "copy") {
      const first = Math.floor(Math.random() * 8),
        second = (first + 3) % 8;
      sequence.current = [first, second];
      speakMimo("Listen!");
      const timers = [
        window.setTimeout(() => play(first), 800),
        window.setTimeout(() => play(second), 1600),
        window.setTimeout(() => {
          hint(first);
          speakMimo("Your turn!");
        }, 2300),
      ];
      return () => timers.forEach((t) => clearTimeout(t));
    }
    speakMimo("Play your beat!");
    hits.current = Array.from({ length: steps }, () => new Set<number>());
    const start = performance.now();
    let timer = 0;
    function tick(n: number) {
      setBeat(n);
      if (n === steps && hits.current.some((h) => h.size)) completeRound();
      if (n >= steps) hits.current[slot(n)].forEach(play);
      timer = window.setTimeout(() => tick(n + 1), Math.max(0, start + (n + 1) * tickMs - performance.now()));
    }
    tick(0);
    return () => clearTimeout(timer);
  }, [mode]);
  return (
    <>
      <div className="studio-row">
        <GameCamera
          observe={(s) => {
            const i = gesture(s);
            if (i >= 0 && i !== last.current) strike(i);
            last.current = i;
          }}
        />
        <button
          aria-label="Copy Mimo"
          aria-pressed={mode === "copy"}
          onClick={() => setMode(mode === "copy" ? "free" : "copy")}
        >
          👂
        </button>
        <button
          aria-label={mode === "loop" ? "Stop loop" : "Record loop"}
          onClick={() => setMode(mode === "loop" ? "free" : "loop")}
        >
          {mode === "loop" ? "⏹️" : "⏺️"}
        </button>
        {beat >= 0 && (
          <span>
            {beat < steps ? "🔴" : "🔁"}
            {[0, 1, 2, 3].map((b) => (b === Math.floor(slot(beat) / 16) ? "🟣" : "⚪"))}
          </span>
        )}
      </div>
      <div className="pads">
        {pads.map((icon, i) => (
          <button
            key={icon}
            style={{ background: colours[i] }}
            aria-label={["Drum", "Whistle", "Horn", "Bird", "Cat", "Do", "Re", "Mi"][i]}
            data-lit={lit === i}
            onPointerDown={() => strike(i)}
            onClick={(e) => {
              if (!e.detail) strike(i);
            }}
          >
            {icon}
            <small>{i + 1}</small>
            {target === i && <span>👆</span>}
          </button>
        ))}
      </div>
    </>
  );
}
