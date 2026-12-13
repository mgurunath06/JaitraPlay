import { useEffect, useRef, useState, type PointerEvent } from "react";
import { speakMimo } from "../components/mimo";
import { completeRound } from "../states/island";
import { Gallery } from "./Gallery";
import { pages, paper, type Point } from "./art";

const tools = ["🪣", "🖌️", "🖍️", "🌈", "✨", "🚙", "🚂", "⭐"];
export const colours = [
  "#ff5266",
  "#ff943b",
  "#ffda35",
  "#48cd84",
  "#25c6ed",
  "#518aff",
  "#ae78fc",
  "#ff81bf",
];
const names = ["Red", "Orange", "Yellow", "Green", "Sky blue", "Blue", "Purple", "Pink"];
const labels = [
  "Fill",
  "Big brush",
  "Crayon",
  "Rainbow",
  "Glitter",
  "Car stamp",
  "Train stamp",
  "Star stamp",
];

export function Book({ rest = false }: { rest?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    board = useRef<ReturnType<typeof paper> | null>(null);
  const drag = useRef<{ id: number; point: Point } | null>(null);
  const [page, choose] = useState(0),
    [tool, pick] = useState(0),
    [colour, tint] = useState(0);
  const [menu, open] = useState(""),
    [saved, mark] = useState("💾");
  const [cursor, aim] = useState<Point>();
  useEffect(() => {
    board.current = paper(canvas.current!);
    board.current.page(0);
    speakMimo("Tap the car to paint it! Pick a colour below.");
  }, []);
  function draw(p: Point, from?: Point) {
    if (!from) board.current!.snapshot();
    board.current!.paint(tools[tool], colours[colour], p, from);
    mark("💾");
  }
  function position(e: PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * 1000) / rect.width,
      y: ((e.clientY - rect.top) * 550) / rect.height,
    };
  }
  async function save() {
    mark("⏳");
    try {
      if (!window.jaitra?.gallery) throw Error();
      await window.jaitra.gallery("save", canvas.current!.toDataURL("image/png"));
      mark("✅");
      completeRound();
      speakMimo("Beautiful! It's in your gallery!");
    } catch {
      mark("⚠️");
      speakMimo("Let's ask a grown up to help save this.");
    }
  }
  function menuButton(icon: string, name: string, id: string) {
    return (
      <button
        aria-label={name}
        onClick={() => {
          open(id);
          speakMimo(name);
        }}
      >
        {icon}
      </button>
    );
  }
  return (
    <>
      {rest ? (
        <div className="studio-row">
          <button aria-label="Save drawing" onClick={save}>
            {saved}
          </button>
          🌙
        </div>
      ) : (
        <div className="studio-row">
          {menuButton(pages[page], "Pick a picture", "pages")}
          {menuButton(tools[tool], "Pick a brush or stamp", "tools")}
          <button
            aria-label="Undo"
            onClick={() => {
              board.current!.back();
              mark("💾");
            }}
          >
            ↩️
          </button>
          {menuButton("🧽", "Clear this picture?", "clear")}
          <button aria-label="Save drawing" disabled={saved === "⏳"} onClick={save}>
            {saved}
          </button>
          {menuButton("🖼️", "My gallery", "gallery")}
        </div>
      )}
      <div className="paper" inert={rest}>
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Colouring page"
          onKeyDown={(e) => {
            const p = cursor ?? { x: 500, y: 275 };
            if (e.key === " " || e.key === "Enter") draw(p);
            else if (e.key.startsWith("Arrow")) {
              const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
                dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
              const next = {
                x: Math.max(0, Math.min(1000, p.x + dx * 20)),
                y: Math.max(0, Math.min(550, p.y + dy * 20)),
              };
              aim(next);
              if (e.shiftKey) draw(next);
            } else return;
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            aim(undefined);
            const point = position(e);
            draw(point);
            if (tool > 0 && tool < 5) {
              drag.current = { id: e.pointerId, point };
              e.currentTarget.setPointerCapture(e.pointerId);
            }
          }}
          onPointerMove={(e) => {
            if (drag.current?.id !== e.pointerId) return;
            const to = position(e);
            draw(to, drag.current.point);
            drag.current.point = to;
          }}
          onLostPointerCapture={() => (drag.current = null)}
        />
        {cursor && <span style={{ left: cursor.x / 10 + "%", top: cursor.y / 5.5 + "%" }}>🎯</span>}
      </div>
      <div className="studio-row" inert={rest}>
        {colours.map((c, i) => (
          <button
            key={c}
            aria-label={names[i]}
            aria-pressed={i === colour}
            style={{ background: c }}
            onClick={() => {
              tint(i);
              if (tool >= 5) pick(0);
              speakMimo(names[i]);
            }}
          >
            {i === colour ? "✓" : ""}
          </button>
        ))}
      </div>
      {!rest && menu && (
        <div className="studio-menu studio-row">
          <button aria-label="Cancel" onClick={() => open("")}>
            ❌
          </button>
          {menu === "gallery" ? (
            <Gallery />
          ) : menu === "clear" ? (
            <button
              aria-label="Confirm clear"
              onClick={() => {
                board.current!.page(page, true);
                mark("💾");
                open("");
              }}
            >
              ✅
            </button>
          ) : (
            (menu === "tools" ? tools : pages).map((icon, i) => (
              <button
                key={icon}
                aria-label={menu === "tools" ? labels[i] : ["Car", "Train", "Cat", "Mimo", "Blank"][i]}
                onClick={() => {
                  if (menu === "tools") {
                    pick(i);
                    speakMimo(labels[i]);
                  } else if (i !== page) {
                    choose(i);
                    board.current!.page(i);
                    mark("💾");
                    if (i === 4) pick(1);
                  }
                  open("");
                }}
              >
                {icon}
              </button>
            ))
          )}
        </div>
      )}
    </>
  );
}
