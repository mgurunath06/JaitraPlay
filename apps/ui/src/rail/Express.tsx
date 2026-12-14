import { useEffect, useRef, useState } from "react";
import { answer, recent, shown, type Visit } from "../states/learning";
import { speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { completeRound } from "../states/island";
import { Controls } from "../road/events";
import { Cruise, feedback } from "../road/cruise";
import { Dashboard } from "../road/Dashboard";
import { Guide } from "../road/Guide";
import { camera } from "../road/camera";
import { sound } from "../road/sound";
import { paints, world } from "../road/world";
import { Journey, trackX, freshStation, trainKey } from "./journey";
import "../road/road.css";
import "./rail.css";

export function Express({ home, unlocked }: { home: () => void; unlocked: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [settings] = useState(readSettings);
  const room = !!settings.roomMode,
    still = !!settings.reducedMotion;
  const [thumb, light] = useState(false);
  const [live, indicator] = useState(false);
  const [end, finish] = useState("");
  const [round, replay] = useState(0);
  const deadline = useRef(0);
  const input = useRef<(key: string) => void>(() => {});
  const choice = useRef({ paint: Number(localStorage.getItem("road.paint")) || 0, engine: 0 });
  const [hud, show] = useState(() => ({
    data: new Cruise(true).snapshot(0),
    engine: 0,
    demo: "",
    left: "",
    right: "",
    effect: "",
    lit: "",
    hint: [] as string[],
  }));
  const go = room ? "💪" : "👍",
    stop = room ? "🙌" : "✋";
  useEffect(() => {
    if (end || !canvas.current) return;
    const view = world(canvas.current, 1, still),
      audio = sound(settings.volumeCap ?? 0.7);
    const train = new Journey(),
      controls = new Controls("express"),
      cruise = new Cruise(true);
    const focus = settings.weeklyFocus ?? "";
    const first = Number(localStorage.getItem("rail.next")) || 0;
    let visit: Visit | undefined;
    let task = freshStation(first,focus,recent("rail_stops"));
    let last = performance.now(),
      frame = 0,
      speed = 0,
      pending = 0,
      shine = 0,
      horn = 0,
      nextHud = 0,
      warning = false,
      spinStart = 0,
      asked = false,
      arrival = 0,
      side = -1,
      cars = 0,
      from = -1,
      crossover = -100,
      green = false;
    let platform = train.fork + 60,
      labels = task.icons;
    let demo = "",
      effect = "",
      lit = "",
      litUntil = 0;
    // First ride: teach one move at a time, out loud and with the matching picture pulsing.
    const lessons: [number, string[], string][] = [
      [5000, ["left", "right"], "Lean your body to the side to change tracks!"],
      [17000, ["horn"], "Open your mouth big, like aaah, to whistle!"],
      [29000, ["wave"], "Wave bye bye with your hand, side to side!"],
    ];
    let lessonStart = 0,
      lesson: string[] = [],
      lessonUntil = 0;

    cruise.next = last + 4500;
    if (!deadline.current) deadline.current = last + (settings.roadMinutes ?? 15) * 60000;
    const start = room ? "Pump your arms to go!" : "Thumbs up to go!";
    demo = go;
    const intro = setTimeout(() => speakMimo("All aboard! " + start), 200);
    function whistle(t: number) {
      horn = t + 800;
      audio.note(660, 0, 0.45, 0.7);
      audio.note(880, 0.14, 0.4, 0.68);
      if (train.distance % 800 >= 500 && train.distance % 800 < 610) audio.note(660, 0.6, 0.22, 0.6);
    }
    function action(key: string) {
      const t = performance.now(),
        d = train.distance;
      clearTimeout(intro);
      if (!feedback(cruise, key, t, d, audio, d % 800 >= 500 && d % 800 < 610)) return;
      shine = t + 750;
      nextHud = 0;
      lit = key === "slow" ? "stop" : key === "pump" ? "go" : key;
      litUntil = t + 900;
      effect =
        (
          {
            go,
            stop,
            horn: "😮",
            turbo: "😁",
            pump: "✊✊",
            wave: "👋",
            lights: "👏",
            left: "👈",
            right: "👉",
          } as Record<string, string>
        )[key] ?? "";
      if (key === "horn") horn = t + 800;
      if (!train.waiting) demo = "";
      if (train.side && !train.arrived && key === "stop") {
        demo = go;
        speakMimo("Nice stop! " + start);
      }
      if (key === "go" && train.waiting && !train.side && !settings.bigKid)
        key = task.answer === -1 ? "left" : "right";
      if (key === "left" || key === "right") {
        const direction = key === "left" ? -1 : 1;
        if (!train.waiting) {
          // Switch tracks straight away on open line; only wait inside a fork's curve.
          const open = trackX(d, 1) === 2.4 && train.fork - d > 60 && d - crossover >= 32;
          if (!open) {
            pending = direction;
            return;
          }
          pending = 0;
          if (direction === side) {
            audio.note(392, 0, 0.3, 0.12);
            return;
          }
          from = side;
          side = direction;
          crossover = Math.ceil(d);
          audio.note(523);
          audio.note(659, 0.12);
          return;
        }
        const result = train.choose(direction, task);
        if (result) answer(visit,result==="chosen");
        if (result === "retry") {
          audio.horn(false);
          speakMimo("Toot toot! Try the other side!");
          demo = task.answer === 1 ? "👉" : "👈";
        } else if (result === "chosen") {
          from = side;
          side = direction;
          crossover = d;
          if (!cruise.target) cruise.target = 20;
          demo = stop;
          speakMimo("Here comes our station!");
        }
      }
    }
    input.current = (k) => action(k);
    function keydown(e: KeyboardEvent) {
      const key = trainKey(e.code);
      if (key) {
        e.preventDefault();
        if (!e.repeat) action(key);
      }
    }
    window.addEventListener("keydown", keydown);
    const close = camera(
      settings.cameraId,
      room,
      (s, t) => {
        const state = controls.read(s, t, room, !!settings.bigKid, false, action);
        light(state.thumb);
        if (!room && !train.distance && !cruise.target && controls.needsHint(s, t)) {
          speakMimo("Show me your thumb, near the camera!");
        }
      },
      indicator,
    );
    function tick(t: number) {
      const dt = Math.max(0, Math.min(0.08, (t - last) / 1000));
      last = t;
      if (!warning && deadline.current - t < 15000) {
        warning = true;
        speakMimo("Almost home, Jaitra. Time to rest soon!");
      }
      const held = train.arrived || (train.waiting && !train.side) || !!spinStart;
      const before = train.distance;
      const limit = held
        ? 0
        : train.side
          ? Math.min(80, (train.fork + 60 - before) * 4 + 5)
          : warning
            ? 60
            : 220;
      const pace = cruise.advance(dt, t, limit);
      speed = cruise.speed / 3.6;
      if (train.advance(held ? 0 : pace * dt)) {
        arrival = t;
        cruise.action("stop", t);
        demo = task.count ? "👋" : "🚉";
        whistle(t);
        speakMimo(task.count ? "Let's count!" : "Great stop, Jaitra!");
      }
      const d = train.distance;
      if (d > platform + 18) platform = train.fork + 60;
      if (platform === train.fork + 60) labels = task.icons;
      if (!asked && train.waiting) {
        asked = true;
        visit = shown("rail_stops",task.key);
        demo = "👈 👉";
        speakMimo(task.prompt + " Lean left or right!");
      }
      if (pending && train.waiting && !train.side) {
        const k = pending;
        pending = 0;
        action(k < 0 ? "left" : "right");
      }
      if (pending && !train.waiting && trackX(d, 1) === 2.4 && train.fork - d > 60 && d - crossover >= 32) {
        const k = pending;
        pending = 0;
        action(k < 0 ? "left" : "right");
      }
      if (train.arrived) {
        const elapsed = t - arrival;
        if (elapsed >= 1600 + train.boarded * 1450) {
          const n = train.board(task);
          if (n) {
            cruise.people++;
            demo = task.icons[0] + " " + n;
            shine = t + 900;
            audio.note(392 + n * 60);
            speakMimo(String(n));
          } else {
            green = true;
            cars++;
            shine = t + 1200;
            whistle(t);
            train.depart();
            asked = false;
            demo = go;
            speakMimo("All aboard, Jaitra! " + (task.kind === "signal" ? "Green! " : "") + start);
            if (train.index < 2) task = freshStation(first + train.index,focus,recent("rail_stops"));
            cruise.action("stop", t);
            cruise.fuel = 100;
          }
        }
      }
      if (green && cruise.target) {
        green = false;
        demo = "";
      }
      if (Math.floor((before - 80) / 400) < Math.floor((d - 80) / 400)) audio.note(146, 0, 0.4, 0.85);
      if (d >= 2880 && !spinStart) {
        spinStart = t;
        whistle(t);
        demo = "🏠";
      }
      const spin = spinStart ? Math.min(1, (t - spinStart) / 3500) : 0;
      if (spin === 1 || t >= deadline.current) {
        if (spin === 1) {
          localStorage.setItem("rail.next", String((first + 2) % 4));
          completeRound();
        }
        finish(t >= deadline.current ? "rest" : "home");
        speakMimo("Hooray, Jaitra! Your train is home!");
        return;
      }
      cruise.missions(t, false, train.waiting || warning || !d);
      if (Math.floor(before / 180) < Math.floor(d / 180)) audio.whoosh();
      audio.update(speed);
      view.render(
        t,
        d,
        trackX(d, side, from, crossover),
        speed,
        t < cruise.boost,
        t < horn,
        choice.current.paint,
        choice.current.engine > 0,
        0,
        [],
        false,
        t < shine,
        {
          side,
          from,
          crossover,
          engine: choice.current.engine,
          cars,
          platform,
          labels,
          waiting: platform !== train.fork + 60 ? 0 : task.count ? task.count - train.boarded : 2,
          boarding: train.arrived
            ? Math.min(1, Math.max(0, (t - arrival - train.boarded * 1450 - 600) / 1000))
            : 0,
          wave: t < shine || t < horn || t < cruise.wave,
          spin: still ? 0 : spin,
        },
        cruise,
      );
      if (t >= nextHud) {
        nextHud = t + 40;
        const choosing = train.waiting && !train.side;
        const hint: string[] = [];
        if (!lessonStart && cruise.target) lessonStart = t;
        if (lessonStart && lessons.length && t - lessonStart >= lessons[0][0] && !train.waiting && !train.arrived) {
          const [, moves, words] = lessons.shift()!;
          lesson = moves;
          lessonUntil = t + 7000;
          speakMimo(words);
        }
        if (t < lessonUntil) hint.push(...lesson);
        if (choosing) {
          if (task.answer <= 0) hint.push("left");
          if (task.answer >= 0) hint.push("right");
        } else if (train.side && !train.arrived && demo === stop) hint.push("stop");
        else if (!cruise.target && !train.arrived && !spinStart) hint.push("go");
        const mission = cruise.snapshot(t).mission;
        if (mission.includes("👋")) hint.push("wave");
        if (mission.includes("📣")) hint.push("horn");
        show({
          lit: t < litUntil ? lit : "",
          hint,
          data: cruise.snapshot(t),
          engine: choice.current.engine,
          demo: green ? "🟢 " + go : demo,
          left: choosing ? task.icons[0] : "",
          right: choosing ? task.icons[1] : "",
          effect: t < horn ? "🎶" : t < shine ? effect + "✨" : "",
        });
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      clearTimeout(intro);
      cancelAnimationFrame(frame);

      close();
      audio.close();
      view.dispose();
      window.removeEventListener("keydown", keydown);
    };
  }, [settings, room, still, go, stop, round, end]);
  const swap = () => {
    choice.current.engine = (choice.current.engine + 1) % Math.min(3, hud.data.rewards + 1);
    speakMimo(
      hud.data.rewards
        ? ["Steam train!", "Electric express!", "Bullet train!"][choice.current.engine]
        : "Win a sticker for a new train!",
    );
  };
  const button = (key: string, icon: string) => (
    <button aria-label={key} onClick={() => input.current(key)}>
      {icon}
    </button>
  );
  return (
    <section className="road express" data-still={still}>
      <canvas
        ref={canvas}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - box.left) / box.width,
            y = (e.clientY - box.top) / box.height;
          if (hud.left) input.current(x < 0.5 ? "left" : "right");
          else if (x > 0.25 && x < 0.75 && y > 0.32 && y < 0.88) swap();
        }}
      />
      {!end && (
        <Dashboard data={hud.data} engine={hud.engine + 1} act={(k) => input.current(k)} still={still} />
      )}
      <header>
        <button aria-label="Home" onClick={home}>
          🏠
        </button>
        <strong>
          {live ? "🟢 📷" : ""} {live && !room && (
            <span style={{ opacity: thumb ? 1 : 0.35, background: thumb ? "#73efab" : "transparent", borderRadius: "50%" }}>
              {thumb ? "👍" : "✋"}
            </span>
          )} {hud.effect}
        </strong>
      </header>
      {!end ? (
        <>
          <aside>
            {paints.slice(0, unlocked ? 4 : 3).map((background, i) => (
              <button
                key={background}
                aria-label={"Paint " + i}
                style={{ background }}
                onClick={() => {
                  choice.current.paint = i;
                  localStorage.setItem("road.paint", String(i));
                }}
              />
            ))}
            <button aria-label="Change engine" onClick={swap}>
              {["🚂", "🚆", "🚄"][hud.engine]}
            </button>
          </aside>
          <div className="companion guard" aria-label="Mimo">
            <span className="ear ear-left" />
            <span className="ear ear-right" />
            <span className="eye eye-left" />
            <span className="eye eye-right" />
            <span className="smile" />
            <span className="cap">🧢</span>
            {hud.effect === "🎶" && <span className="toot">🎶</span>}
          </div>
          <Guide rail room={room} lit={hud.lit} hint={hud.hint} />
          <b className="demo">{hud.demo}</b>
          <footer>
            {button("stop", stop)}
            {button("left", "⬅️" + hud.left)}
            {button("horn", "😮")}
            {button("right", hud.right + "➡️")}
            {button("turbo", "😁")}
            {button("go", go)}
          </footer>
        </>
      ) : (
        <div className="park">
          🎉 🚂 ⭐<button onClick={home}>🏠</button>
          {end === "home" && (
            <button
              onClick={() => {
                finish("");
                replay(round + 1);
              }}
            >
              GO!
            </button>
          )}
        </div>
      )}
    </section>
  );
}
