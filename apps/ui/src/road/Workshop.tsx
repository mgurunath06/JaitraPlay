import { useEffect, useRef, useState } from "react";
import { speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { completeRound } from "../states/island";
import { sound } from "./sound";
import { camera } from "./camera";
import { paints, world } from "./world";
import { cells, icons, labels, route, save, scrub, shelf, snap, x, y, type Layout } from "./trackGrid";
import "./workshop.css";

type Audio = ReturnType<typeof sound>;
export function Workshop({ wash, home, unlocked }: { wash: boolean; home: () => void; unlocked: boolean }) {
  const [settings] = useState(readSettings);
  const audio = useRef<Audio | null>(null);
  const [parked, park] = useState(false);
  useEffect(() => {
    const timer = setTimeout(
      () => {
        park(true);
        speakMimo("Time to park. Welcome home!");
      },
      (settings.roadMinutes ?? 15) * 60000,
    );
    audio.current = sound(settings.volumeCap ?? 0.7, true);
    return () => {
      clearTimeout(timer);
      audio.current?.close();
    };
  }, [settings]);
  const still = !!settings.reducedMotion;
  return (
    <section className="road workshop" data-still={still}>
      {parked ? (
        <div className="park">⭐ 🏡</div>
      ) : wash ? (
        <Wash audio={audio} still={still} unlocked={unlocked} id={settings.cameraId} />
      ) : (
        <Builder audio={audio} still={still} />
      )}
      <button className="work-home" aria-label="Park" onClick={home}>
        🏠
      </button>
    </section>
  );
}
type Props = { audio: { current: Audio | null }; still: boolean };
function Wash({ audio, still, unlocked, id }: Props & { unlocked: boolean; id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    sponge = useRef<HTMLSpanElement>(null);
  const [live, indicator] = useState(false),
    [progress, show] = useState(-1);
  const [paint, choose] = useState(Number(localStorage.getItem("road.paint")) || 0);
  const color = useRef(paint),
    move = useRef<(a: number, b: number) => void>((): void => {});
  useEffect(() => {
    const view = world(canvas.current!, 0, still, "wash");
    const start = performance.now();
    let frame = 0,
      amount = -1,
      lastNote = 0,
      stop = () => {},
      lastHand: number[] | undefined;
    function rub(delta: number) {
      if (amount < 0 || amount >= 1) return;
      const next = scrub(amount, delta);
      if (next === amount) return;
      amount = next;
      show(amount);
      if (performance.now() - lastNote > 140) {
        audio.current?.note(420 + amount * 500, 0, 0.35);
        lastNote = performance.now();
      }
      if (amount === 1) {
        stop();
        stop = () => {};
        completeRound();
        audio.current?.horn(false);
        speakMimo("Sparkling clean, Jaitra! You got a sticker!");
      }
    }
    function point(a: number, b: number) {
      if (sponge.current) {
        sponge.current.style.left = a * 100 + "%";
        sponge.current.style.top = b * 100 + "%";
      }
    }
    let mouse: number[] | undefined;
    move.current = (a, b) => {
      if (a < 0.18 || a > 0.82 || b < 0.23 || b > 0.95) {
        mouse = undefined;
        return;
      }
      point(a, b);
      if (mouse) {
        const delta = Math.hypot(a - mouse[0], b - mouse[1]);
        if (delta < 0.009) return;
        rub(delta);
      }
      mouse = [a, b];
    };
    function key(e: KeyboardEvent) {
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        rub(0.12);
      }
    }
    window.addEventListener("keydown", key);
    function tick(t: number) {
      const fraction = still ? 1 : Math.min(1, Math.max(0, (t - start) / 1650));
      if (fraction === 1 && amount < 0) {
        amount = 0;
        show(0);
        speakMimo("Wave your hand to scrub the car! Tap a colour to paint it.");
        stop = camera(
          id,
          false,
          (s) => {
            const hand = s.hands?.[0]?.[9];
            if (s.handsRan === false) return;
            if (!hand) {
              lastHand = undefined;
              return;
            }
            point(1 - hand.x, hand.y);
            if (lastHand) {
              const delta = Math.hypot(hand.x - lastHand[0], hand.y - lastHand[1]);
              if (delta < 0.009) return;
              rub(delta);
            }
            lastHand = [hand.x, hand.y];
          },
          indicator,
          undefined,
          "hands",
        );
      }
      view.render(
        t,
        fraction * 22,
        0,
        fraction < 1 ? 12 : 0,
        false,
        false,
        color.current,
        false,
        0,
        [],
        false,
        amount === 1,
      );
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      stop();
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", key);
      view.dispose();
    };
  }, [audio, id, still]);
  return (
    <>
      <canvas
        ref={canvas}
        onPointerMove={(e) => move.current(e.clientX / innerWidth, e.clientY / innerHeight)}
      />
      {live && <strong className="wash-camera">🟢 📷</strong>}
      <aside>
        {paints.slice(0, unlocked ? 4 : 3).map((p, i) => (
          <button
            key={p}
            aria-label={"Paint " + i}
            aria-pressed={paint === i}
            style={{ background: p }}
            onClick={() => {
              color.current = i;
              choose(i);
              localStorage.setItem("road.paint", String(i));
              audio.current?.note(523);
            }}
          />
        ))}
      </aside>
      {progress >= 0 && progress < 1 && (
        <div className="suds">
          <i />
          <i />
          {Array.from(
            { length: 45 },
            (_, i) =>
              i / 45 >= progress && (
                <b
                  key={i}
                  style={{
                    left: 32 + ((i * 13) % 9) * 4 + "%",
                    top: 41 + ((i * 7) % 5) * 8 + "%",
                    animationDelay: -i * 0.3 + "s",
                  }}
                />
              ),
          )}
          <span ref={sponge}>🧽</span>
          <em>👋</em>
          <progress value={progress} max={1} />
        </div>
      )}
      {progress === 1 && <div className="wash-star">✨ ⭐ ✨</div>}
    </>
  );
}

function Track({ layout, vehicle, still }: { layout: Layout; vehicle?: string; still?: boolean }) {
  const path = route(layout)!;
  const segments = path.map((p, i) => {
    const a = path[(i + path.length - 1) % path.length],
      b = path[(i + 1) % path.length];
    const mid = (q: number) => [50 * (x(p) + x(q) + 1), 50 * (y(p) + y(q) + 1)].join(" ");
    return { start: mid(a), curve: "Q" + (100 * x(p) + 50) + " " + (100 * y(p) + 50) + " " + mid(b) };
  });
  const line = "M" + segments[0].start + segments.map((s) => s.curve).join("") + "Z";
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true">
      {segments.map(({ start, curve }, i) => {
        const p = path[i],
          piece = layout[p],
          d = "M" + start + curve;
        return (
          <g key={p} opacity={piece === undefined ? 0.32 : 1}>
            <path d={d} fill="none" stroke="#34455e" strokeWidth="29" />
            <path d={d} fill="none" stroke="#ffdb94" strokeWidth="17" strokeDasharray="5 6" />
            {piece > 1 && (
              <text x={x(p) * 100 + 50} y={y(p) * 100 + 56} textAnchor="middle" fontSize="50">
                {icons[piece]}
              </text>
            )}
          </g>
        );
      })}
      {vehicle && (
        <g>
          <animateMotion path={line} dur={still ? "18s" : "10s"} repeatCount="indefinite" />
          <text textAnchor="middle" y="16" fontSize="59">
            {vehicle}
          </text>
        </g>
      )}
    </svg>
  );
}
const storage = "road.tracks";
function Builder({ audio, still }: Props) {
  const [layout, set] = useState<Layout>({}),
    [piece, pick] = useState(0),
    [vehicle, ride] = useState("");
  const [items, store] = useState(() => shelf(localStorage.getItem(storage)));
  const [drag, dragTo] = useState<number[]>();
  useEffect(() => {
    if (!vehicle) {
      speakMimo("Drag a piece to the grass. Tap the wand to help, then pick a ride!");
      return;
    }
    const timer = setTimeout(
      () => {
        completeRound();
        audio.current?.horn(false);
        speakMimo("Back home! You built a wonderful track!");
      },
      still ? 18000 : 10000,
    );
    return () => clearTimeout(timer);
  }, [vehicle, still, audio]);
  function finish(v: string) {
    const next = save(layout, items);
    set(next[0]);
    store(next);
    ride(v);
    audio.current?.horn(false);
    speakMimo(v ? "All aboard!" : "Track ready! Tap the train or car.");
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch {
      speakMimo("Let's play here!");
    }
  }
  function place(p: number) {
    const next = snap(layout, p, piece);
    set(next);
    audio.current?.note(440 + piece * 80);
    if (next === layout) speakMimo("Let's ride! Tap the train or car.");
  }
  return (
    <div className="builder">
      <div className="tools">
        {!vehicle &&
          icons.map((icon, i) => (
            <button
              key={icon}
              aria-label={labels[i]}
              aria-pressed={piece === i}
              onClick={() => {
                pick(i);
                speakMimo(labels[i]);
              }}
              onPointerDown={(e) => {
                pick(i);
                e.currentTarget.setPointerCapture(e.pointerId);
                audio.current?.note(330);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo([e.clientX, e.clientY]);
              }}
              onPointerCancel={() => dragTo(undefined)}
              onPointerUp={(e) => {
                dragTo(undefined);
                const cell = document.elementFromPoint(e.clientX, e.clientY)?.getAttribute("data-cell");
                if (cell !== null && cell !== undefined) place(+cell);
              }}
            >
              {icon}
            </button>
          ))}
      </div>
      <div className="board">
        <Track layout={layout} vehicle={vehicle} still={still} />
        {!vehicle &&
          cells.map((i) => (
            <button key={i} data-cell={i} aria-label={"Place " + i} onClick={() => place(i)} />
          ))}
        {!vehicle && !Object.keys(layout).length && <span>👆</span>}
      </div>
      <div className="shelf">
        {!vehicle &&
          items.map((item, i) => (
            <button
              aria-label={"Track " + (i + 1)}
              key={i}
              onClick={() => {
                set(item);
                audio.current?.note(660);
                speakMimo("Pick your ride!");
              }}
            >
              <Track layout={item} />
            </button>
          ))}
      </div>
      <footer>
        {vehicle ? (
          <button aria-label="Build" onClick={() => ride("")}>
            🛠️
          </button>
        ) : (
          <>
            <button
              aria-label="New"
              onClick={() => {
                set({});
                audio.current?.note(330);
              }}
            >
              ➕
            </button>
            <button aria-label="Complete" onClick={() => finish("")}>
              🪄
            </button>
            {["🚂", "🚙"].map((v) => (
              <button key={v} aria-label={v === "🚂" ? "Train" : "Car"} onClick={() => finish(v)}>
                {v}
              </button>
            ))}
          </>
        )}
      </footer>
      {drag && (
        <span className="piece" style={{ left: drag[0], top: drag[1] }}>
          {icons[piece]}
        </span>
      )}
    </div>
  );
}
