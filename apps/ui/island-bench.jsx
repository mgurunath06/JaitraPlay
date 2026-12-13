// Run npm run dev, open /island-bench.html at the target resolution, and leave it foregrounded.
import { createRoot } from "react-dom/client";
import "./src/theme/global.css";
import { IslandScene } from "./src/states/IslandScene";
import { places } from "./src/states/island";
import "./src/states/island.css";

createRoot(document.querySelector("#root")).render(<section className="island">
  <header><h1>Mimo’s Island</h1></header>
  <div className="sea">
    <IslandScene paused={false} reduced={false} decorated />
    {places.map(p => <button key={p.id} className="landmark" style={{ left: p.x + "%", top: p.y + "%" }}>
      <span>{p.title}</span></button>)}
  </div>
  <footer>Today with Mimo</footer>
</section>);

const worker = new Worker("/camera/pose-worker.js");
const blank = new OffscreenCanvas(640, 480);
blank.getContext("2d").fillRect(0, 0, 640, 480);
let backend = "unavailable", samples = 0, finished = false;
worker.onmessage = ({ data }) => {
  if (finished || data.type === "error") return;
  backend = data.backend;
  if (data.type === "result") samples++;
  setTimeout(() => {
    if (finished) return;
    const frame = blank.transferToImageBitmap();
    worker.postMessage({ type: "frame", time: performance.now(), frame }, [frame]);
  }, 66);
};
worker.postMessage({ type: "init", preferGpu: true });
setTimeout(() => {
  const canvas = document.querySelector("canvas");
  const gl = canvas.getContext("webgl2");
  const debug = gl?.getExtension("WEBGL_debug_renderer_info");
  const renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unknown";
  const times = [];
  samples = 0;
  function measure(now) {
    if (times.length && now - times[0] >= 10000 || !gl) {
      finished = true;
      worker.terminate();
      const fps = gl ? (1000 * times.length / (now - times[0])).toFixed(1) : "no WebGL2";
      document.querySelector("output").textContent = JSON.stringify({
        width: innerWidth, height: innerHeight, renderer, fps, backend, samples, bufferWidth: canvas.width,
      });
      return;
    }
    times.push(now);
    requestAnimationFrame(measure);
  }
  requestAnimationFrame(measure);
}, 4000);
