export const pages = ["🚙", "🚂", "🐱", "😊", "📄"];
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const wheel = (x: number) => [circle(x, 420, 75), circle(x, 420, 32)];
const face = [circle(385, 250, 30), circle(615, 250, 30), "M405 340 Q500 470 595 340 Q500 382 405 340Z"];
const outlines = [
  [
    "M100 390V300Q100 245 180 240L290 105Q310 80 350 80H605Q650 80 680 120L762 235Q910 245 910 315V390Q910 420 865 420H145Q100 420 100 390Z",
    "M254 235L350 125H450V235Z",
    "M500 125H605L690 235H500Z",
    circle(854, 308, 28),
    ...wheel(285),
    ...wheel(720),
  ],
  [
    "M120 380V90H410V380Z",
    "M85 90V45H445V90Z",
    "M175 145H355V275H175Z",
    "M660 230V100H765V230Z",
    "M630 100V55H795V100Z",
    "M410 215H790Q875 215 875 300V380H410Z",
    "M85 350H910V420H85Z",
    ...wheel(240),
    ...wheel(500),
    ...wheel(760),
  ],
  [
    "M240 290L260 38L410 122Q500 90 590 122L740 38L760 290C790 580 210 580 240 290Z",
    ...face,
    "M470 302H530L500 333Z",
    circle(310, 325, 32),
    circle(690, 325, 32),
  ],
  [
    circle(255, 150, 82),
    circle(745, 150, 82),
    circle(200, 413, 70),
    circle(800, 413, 70),
    "M250 270C250 -35 750 -35 750 270C750 590 250 590 250 270Z",
    ...face,
  ],
  [],
];
export function region<T>(paths: T[], inside: (p: T) => boolean) {
  for (let i = paths.length - 1; i >= 0; i--) if (inside(paths[i])) return i;
  return -1;
}
export function remember<T>(history: T[], item: T) {
  if (history.length >= 8) history.shift();
  history.push(item);
}
export function undo<T>(history: T[], current: T) {
  return history.pop() ?? current;
}
export type Point = { x: number; y: number };
export function paper(canvas: HTMLCanvasElement) {
  const width = 1800,
    height = 990;
  canvas.width = width;
  canvas.height = height;
  const view = canvas.getContext("2d")!;
  let layer = new OffscreenCanvas(width, height);
  let paths: Path2D[] = [];
  const history: OffscreenCanvas[] = [];
  function show() {
    view.drawImage(layer, 0, 0);
  }
  function snapshot() {
    const copy = new OffscreenCanvas(width, height);
    copy.getContext("2d")!.drawImage(layer, 0, 0);
    remember(history, copy);
  }
  function page(index: number, clear = false) {
    if (clear) snapshot();
    else history.length = 0;
    paths = outlines[index].map((d) => new Path2D(d));
    const c = layer.getContext("2d")!;
    c.setTransform(1.8, 0, 0, 1.8, 0, 0);
    c.fillStyle = "white";
    c.fillRect(0, 0, 1000, 550);
    c.strokeStyle = "#253056";
    c.lineWidth = 9;
    c.lineJoin = "round";
    for (const p of paths) {
      c.fill(p);
      c.stroke(p);
    }
    show();
  }
  function paint(tool: string, color: string, to: Point, from?: Point) {
    const c = layer.getContext("2d")!;
    c.setTransform(1.8, 0, 0, 1.8, 0, 0);
    c.lineJoin = "round";
    c.fillStyle = c.strokeStyle = color;
    if (tool === "🪣") {
      const i = region(paths, (p) => c.isPointInPath(p, to.x * 1.8, to.y * 1.8));
      // Subtract every foreground shape so overlapping wheels and eyes retain their colours.
      c.save();
      for (const p of paths.slice(i + 1)) {
        const mask = new Path2D(p);
        mask.rect(0, 0, 1000, 550);
        c.clip(mask, "evenodd");
      }
      if (i < 0) c.fillRect(0, 0, 1000, 550);
      else c.fill(paths[i]);
      c.restore();
      c.strokeStyle = "#253056";
      c.lineWidth = 9;
      c.save();
      for (let j = paths.length - 1; j >= 0; j--) {
        const p = paths[j];
        c.stroke(p);
        const mask = new Path2D(p);
        mask.rect(0, 0, 1000, 550);
        c.clip(mask, "evenodd");
      }
      c.restore();
    } else if (["🚙", "🚂", "⭐"].includes(tool)) {
      c.font = "94px Segoe UI Emoji";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(tool, to.x, to.y);
    } else {
      const start = from ?? to;
      c.lineCap = "round";
      c.lineWidth = tool === "🖍️" ? 24 : 52;
      if (tool === "🌈") c.strokeStyle = `hsl(${(to.x + to.y) % 360} 90% 55%)`;
      c.beginPath();
      c.moveTo(start.x, start.y);
      c.lineTo(to.x + 0.01, to.y);
      c.stroke();
      if (tool === "✨") {
        c.fillStyle = "white";
        c.font = "26px sans-serif";
        c.fillText("✦", to.x - 10, to.y + 8);
      }
    }
    show();
  }
  return {
    page,
    paint,
    snapshot,
    back() {
      layer = undo(history, layer);
      show();
    },
  };
}
