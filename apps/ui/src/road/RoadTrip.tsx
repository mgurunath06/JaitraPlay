import { answer, pick, recent, shown, tripPool, type Visit } from "../states/learning";
import { useEffect, useRef, useState } from "react";
import { speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { completeRound } from "../states/island";
import { gate, gateHit, keys, Lap } from "./drive";
import { Controls } from "./events";
import { Cruise, feedback, traffic, pickupLane } from "./cruise";
import { Dashboard } from "./Dashboard";
import { Guide } from "./Guide";
import { camera } from "./camera";
import { sound } from "./sound";
import { paints, tracks, world } from "./world";
import "./road.css";

export function RoadTrip({
  home,
  unlocked,
  night = false,
}: {
  night?: boolean;
  home: () => void;
  unlocked: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [settings] = useState(readSettings);
  const [track, setTrack] = useState(0),
    [round, replay] = useState(0);
  const [thumb, light] = useState(false);
  const [live, indicator] = useState(false),
    [end, finish] = useState("");
  const [hud, show] = useState(() => ({
    data: new Cruise().snapshot(0),
    hand: "",
    face: "",
    demo: "",
    coins: 0,
    stars: 0,
    goal: "",
    red: false,
    lit: "",
    hint: [] as string[],
  }));
  const choice = useRef({ paint: Number(localStorage.getItem("road.paint")) || 0, van: false });
  const input = useRef<(key: string) => void>(() => {});
  const deadline = useRef(0);
  const retryNumber = useRef(false);
  const [calm, relax] = useState(false);
  const room = !!settings.roomMode,
    still = calm || !!settings.reducedMotion;
  useEffect(() => {
    if (end || !canvas.current) return;
    const view = world(canvas.current, track, still, night ? "night" : undefined);
    const audio = sound((settings.volumeCap ?? 0.7) * (calm ? 0.45 : 1), calm);
    const controls = new Controls("road"),
      cruise = new Cruise(),
      lap = new Lap();
    let last = performance.now(),
      honk = 0,
      shine = 0,
      frame = 0,
      warning = false;
    const stops = tripPool(["toll","fuel"]);
    let stopVisit: Visit | undefined;
    let stopItem = stops[0];
    let hand = "",
      face = "",
      count = 0,
      barrier = "",
      waitUntil = 0;
    const passed = new Set<number>();
    cruise.next = last + 4200;
    let red = !calm && track === 0,
      greenAt = 0,
      asked = false,
      gateAt = calm ? Infinity : 730,
      number = retryNumber.current,
      prompted = false;
    let goal = "",
      demo = "",
      nextHud = 0,
      lit = "",
      litUntil = 0;
    // First ride: teach one move at a time, out loud and with the matching picture pulsing.
    const lessons: [number, string[], string][] = [
      [5000, ["left", "right"], "Lean your body to the side to change lanes!"],
      [17000, ["horn"], "Open your mouth big, like aaah, to honk!"],
      [29000, ["wave"], "Wave bye bye with your hand, side to side!"],
    ];
    let lessonStart = 0,
      lesson: string[] = [],
      lessonUntil = 0;

    if (!deadline.current) deadline.current = last + (settings.roadMinutes ?? 15) * 60000;
    const go = room ? "🏃" : "👍",
      stop = room ? "🙌" : "✋";
    demo = go;
    if (calm) {
      cruise.action("go", last);
      cruise.tollClosed = false;
      demo = "";
    }
    const intro = setTimeout(
      () =>
        speakMimo(
          calm
            ? "A soft ride under the stars."
            : room
              ? "Run to go!"
              : "Thumbs up to go! Then rest your hands.",
        ),
      250,
    );
    function action(key: string) {
      clearTimeout(intro);
      const t = performance.now(),
        d = lap.distance;
      if (!feedback(cruise, key, t, d, audio, track === 1 && d % 800 >= 500 && d % 800 < 610)) return;
      if (key === "horn") honk = t + 850;
      lit = key === "slow" ? "stop" : key === "pump" ? "go" : key;
      litUntil = t + 900;
      hand =
        (
          { go, stop, left: "👈", right: "👉", wave: "👋", pump: "✊✊", lights: "👏" } as Record<
            string,
            string
          >
        )[key] ?? "";
      face = key === "horn" ? "😮" : key === "turbo" ? "😁" : "";
      if (!barrier && !asked) demo = "";
      shine = t + 800;
    }
    input.current = action;
    const stopCamera = camera(
      settings.cameraId,
      room,
      (s, t) => {
        const state = controls.read(s, t, room, !!settings.bigKid, !!settings.headSteer, action);
        light(state.thumb);
        if (!room && !lap.distance && !cruise.target && controls.needsHint(s, t)) {
          speakMimo("Show me your thumb, near the camera!");
        }
      },
      indicator,
    );
    function down(e: KeyboardEvent) {
      const key = keys(e.code);
      if (!key) return;
      e.preventDefault();
      if (!e.repeat) action(key);
    }
    window.addEventListener("keydown", down);
    function tick(t: number) {
      const dt = Math.max(0, Math.min(0.08, (t - last) / 1000));
      last = t;
      if (!warning && deadline.current - t < 15000) {
        warning = true;
        speakMimo("Almost home, Jaitra. Let's park soon!");
      }
      const before = lap.distance,
        prevTime = cruise.trafficTime;
      const brake = cruise.target === 0;
      const pace = cruise.advance(dt, t, barrier || greenAt ? 0 : calm ? 36 : warning ? 60 : 220);
      const speed = cruise.speed / 3.6,
        x = cruise.x;
      if (!barrier && !greenAt) lap.advance(pace, dt, completeRound);
      const d = lap.distance;
      if (red && d > 265 && !asked) {
        asked = true;
        demo = room ? "🙌" : "✋";
        speakMimo("Red light! " + (room ? "Hands up to stop!" : "Palm to stop!"));
      }
      if (red && asked && !greenAt && (brake || d >= 367)) {
        cruise.stopped = brake;
        greenAt = t + 1800;
        cruise.action("stop", t);
      }
      if (greenAt && t >= greenAt) {
        cruise.lightPassed = true;
        red = asked = false;
        greenAt = 0;
        demo = cruise.target ? "" : go;
        speakMimo("Great stop! Green! " + (room ? "Run!" : "Thumbs up!"));
      }
      if (!prompted && gateAt - d < 112) {
        prompted = true;
        goal = gate(settings.weeklyFocus ?? "", number)[Number(number)];
        const way = number ? (cruise.lane < 1 ? " Lean right!" : "") : cruise.lane > 0 ? " Lean left!" : "";
        speakMimo("Drive through " + goal + "!" + way);
      }
      if (d >= gateAt) {
        if (gateHit(x, number)) {
          shine = t + 1200;
          cruise.stars++;
          audio.note(880);
          speakMimo("You found it, Jaitra!");
          retryNumber.current = false;
          number = !number;
        } else {
          retryNumber.current = number;
          audio.horn(false);
          speakMimo("Beep beep! Let's try again!");
        }
        goal = "";
        prompted = false;
        gateAt += 1930;
      }
      const crossed = (offset: number, period: number) =>
        Math.floor((before - offset) / period) < Math.floor((d - offset) / period);
      for (const [i, car] of traffic.entries()) {
        const pos = car.start + cruise.trafficTime * 3;
        if (before < car.start + prevTime * 3 && d >= pos && !passed.has(i)) {
          passed.add(i);
          if (!calm) audio.whoosh();
          if (!calm && Math.abs(x - car.lane * 3.15) > 2.5) {
            if (car.kind === "bus") cruise.buses++;
            shine = t + 750;
            if (!asked && !goal && !barrier && !warning) speakMimo("Great pass!");
          }
        }
      }
      if (!calm && crossed(40, 100)) {
        const n = Math.floor(d / 100) * 100 + 40;
        if (Math.abs(x - pickupLane(n) * 3.15) < 1.6) {
          if (n % 200 === 40) cruise.coins++;
          else cruise.stars++;
          shine = t + 800;
          audio.note(784);
        }
      }
      if (!calm && crossed(468, 800) && Math.abs(x) < 1.65) action("turbo");
      if (!calm && crossed(320, 800)) audio.note(494);
      if (!calm && crossed(80, 400)) audio.note(146, 0, 0.45, 0.8);
      if (!calm && (crossed(1100, 5000) || crossed(2300, 5000))) {
        const kind = d % 5000 < 1500 ? "toll" : "fuel";
        barrier = kind==="toll" ? "🪙" : "⛽";
        stopItem = pick(stops.filter(s=>s.kind===kind),recent("road_stops"),kind==="toll" ? 1 : 2);
        stopVisit = shown("road_stops",stopItem.key);
        count = 0;
        waitUntil = t + 1800;
        speakMimo(`Count ${stopItem.count} ${kind==="toll" ? "coins" : "drops"} for the ${stopItem.object} truck!`);
      }
      if (barrier && t >= waitUntil) {
        if (count < stopItem.count) {
          count++;
          demo = stopItem.icon + " " + barrier.repeat(count);
          speakMimo(String(count));
          waitUntil = t + 1150;
          if (barrier === "⛽") cruise.fuel = Math.min(100, cruise.fuel + 100/stopItem.count);
          else if (cruise.coins) cruise.coins--;
        } else {
          answer(stopVisit,true);
          cruise.tollClosed = false;
          barrier = demo = "";
          audio.note(880);
        }
      }
      if (!calm) cruise.missions(t, track === 0, !!(goal || asked || barrier || warning || !d));
      if (lap.finished || t >= deadline.current) {
        view.render(t, d, x, 0, false, false, choice.current.paint, choice.current.van, 0, [], false, true);
        finish(lap.finished && t < deadline.current ? "lap" : "home");
        speakMimo("Hooray, Jaitra! Let's park the car. Welcome home!");
        return;
      }
      if (calm) audio.lullaby();
      else audio.update(speed);
      view.render(
        t,
        d,
        x,
        speed,
        t < cruise.boost,
        t < honk,
        choice.current.paint,
        choice.current.van,
        gateAt,
        gate(settings.weeklyFocus ?? "", number),
        red,
        t < shine,
        undefined,
        cruise,
      );
      if (t > nextHud) {
        nextHud = t + 33;
        // Point at the move Mimo is asking for right now.
        const hint: string[] = [];
        if (!calm && !lessonStart && cruise.target) lessonStart = t;
        if (lessonStart && lessons.length && t - lessonStart >= lessons[0][0] && !goal && !barrier && !asked) {
          const [, moves, words] = lessons.shift()!;
          lesson = moves;
          lessonUntil = t + 7000;
          speakMimo(words);
        }
        if (t < lessonUntil) hint.push(...lesson);
        if (goal) {
          if (number && cruise.lane < 1) hint.push("right");
          if (!number && cruise.lane > 0) hint.push("left");
        }
        if (red && asked && !greenAt) hint.push("stop");
        if (!calm && !cruise.target && !barrier && !greenAt && !(red && asked)) hint.push("go");
        const mission = cruise.snapshot(t).mission;
        if (mission.includes("👋")) hint.push("wave");
        if (mission.includes("📣")) hint.push("horn");
        show({
          lit: t < litUntil ? lit : "",
          hint,
          data: cruise.snapshot(t),
          hand: t < shine ? hand : "",
          face: t < shine ? face : "",
          demo,
          coins: cruise.coins,
          stars: cruise.stars,
          goal,
          red: red && asked,
        });
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      clearTimeout(intro);
      cancelAnimationFrame(frame);

      stopCamera();
      audio.close();
      view.dispose();
      window.removeEventListener("keydown", down);
    };
  }, [settings, room, still, track, round, end, night, calm]);
  const button = (key: string, icon: string) => (
    <button aria-label={key} onClick={() => input.current(key)}>
      {icon}
    </button>
  );
  return (
    <section className="road" data-still={still}>
      <canvas
        ref={canvas}
        onClick={(e) => {
          const x = e.clientX / innerWidth,
            y = e.clientY / innerHeight;
          if (Math.abs(x - 0.5) < 0.15 && y > 0.48 && y < 0.86) choice.current.van = !choice.current.van;
        }}
      />
      {!end && <Dashboard data={hud.data} act={(k) => input.current(k)} still={still} />}
      <header>
        <button aria-label="Park" onClick={home}>
          🏠
        </button>
        {!end &&
          tracks.map((name, i) => (
            <button
              key={name}
              aria-label={name}
              aria-pressed={i === track}
              onClick={() => {
                setTrack(i);
                speakMimo(name);
              }}
            >
              {["🏘️", "⛰️", "🏖️"][i]}
            </button>
          ))}
        {night && !end && (
          <button aria-label="Wind down" aria-pressed={calm} onClick={() => relax(!calm)}>
            {calm ? "🌙" : "😴"}
          </button>
        )}
        <strong>
          {live ? "🟢 📷" : ""} {live && !room && (
            <span style={{ opacity: thumb ? 1 : 0.35, background: thumb ? "#73efab" : "transparent", borderRadius: "50%" }}>
              {thumb ? "👍" : "✋"}
            </span>
          )} {hud.hand} {hud.face}
        </strong>
        <strong>
          🪙 {hud.coins} ⭐ {hud.stars}
        </strong>
      </header>
      {!end && (
        <>
          <aside>
            {paints.slice(0, unlocked ? 4 : 3).map((color, i) => (
              <button
                key={color}
                aria-label={"Paint " + i}
                style={{ background: color }}
                onClick={() => {
                  choice.current.paint = i;
                  localStorage.setItem("road.paint", String(i));
                }}
              />
            ))}
            <button aria-label="Change car" onClick={() => (choice.current.van = !choice.current.van)}>
              🚗
            </button>
          </aside>
          {!calm && <Guide rail={false} room={room} lit={hud.lit} hint={hud.hint} />}
          <b className="demo">
            {hud.red ? "🔴" : ""}
            {hud.goal || hud.demo}
          </b>
          <footer>
            {button("stop", room ? "🙌" : "✋")}
            {button("horn", "📣")}
            {button("left", "⬅️")}
            {button("right", "➡️")}
            {button("turbo", "😁")}
            {button("go", room ? "🏃" : "👍")}
          </footer>
        </>
      )}
      {end && (
        <div className="park">
          🎉 🚙 ⭐<button onClick={home}>🏠</button>
          {end === "lap" && (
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
