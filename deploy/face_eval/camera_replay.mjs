// Short-mode fallback for hosts where headless rendering exits mid-run.
// Repeat the worker's box sequence with real loopback votes at 3 Hz.
import { readFileSync } from "node:fs";
import { Tracker } from "../../apps/ui/src/camera/tracking.mjs";

const { boxes, crop, port } = JSON.parse(readFileSync(0, "utf8"));
const tracker = new Tracker();
const times = [];
let last, changes = 0;
for (let i = 0; i < 1820; i++) {
  const time = i * 1000 / 30;
  const [track] = tracker.update([boxes[i % boxes.length]], time);
  if (time >= track.due) {
    track.due = time + 333;
    const start = performance.now();
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/identity/embed`, {
      method:"POST", redirect:"error", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({crops:[crop]}),
    });
    if (!res.ok) throw Error("Loopback failed");
    const {results:[match]} = await res.json();
    if (i >= 20) times.push(performance.now()-start);
    track.identity.vote(match.name,time);
  }
  if (i === 19 && track.identity.name !== "Jaitra") throw Error("No initial lock");
  if (i >= 20 && last !== track.identity.name) changes++;
  last = track.identity.name;
}
console.log({changes, samples:times.length, p95:times.sort((a,b)=>a-b)[Math.ceil(.95*times.length)-1]});
