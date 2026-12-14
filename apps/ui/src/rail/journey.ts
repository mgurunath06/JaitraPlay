import { pick, tripPool } from "../states/learning";
import { Driver, keys, type Sample } from "../road/drive";
import type { coreClient } from "../app/coreClient";

export function trainKey(code: string) {
  return code === "KeyW" ? "horn" : code === "KeyV" ? "wave" : keys(code);
}
export class Engineer {
  driver = new Driver();
  arm = 0;
  last = -Infinity;
  read(s: Sample, t: number, room: boolean, big: boolean) {
    const state = this.driver.read(s, t, room, false, big);
    let go = state.go,
      point = 0;
    if (room) {
      const p = s.pose;
      go = false;
      if (p?.[16] && p[11] && p[12] && p[15]) {
        const delta = p[15].y - p[16].y;
        if (Math.abs(delta) > 0.035 && Math.sign(delta) !== this.arm) {
          go = !!this.arm && t - this.last < 1400;
          this.arm = Math.sign(delta);
          this.last = t;
        }
        for (const i of [15, 16]) {
          const dx = p[i].x - p[i - 4].x;
          if (Math.abs(dx) > 0.11 && Math.abs(p[i].y - p[i - 4].y) < 0.13) point = -Math.sign(dx);
        }
      }
    } else {
      for (const hand of s.hands ?? []) {
        const tip = hand[8],
          base = hand[5] ?? hand[6];
        if (!tip || !base) continue;
        const dx = (tip.x - base.x) * s.aspect;
        if (Math.abs(dx) > 0.022 && Math.abs(dx) > 1.25 * Math.abs(tip.y - base.y)) point = -Math.sign(dx);
      }
    }
    return {
      ...state,
      go: go && !state.stop,
      point: point || (big && Math.abs(state.steer) > (big ? 0.22 : 0.42) ? Math.sign(state.steer) : 0),
    };
  }
}

export type Stop = {
  kind: "letter" | "count" | "signal" | "rhyme";
  prompt: string;
  icons: string[];
  answer: number;
  count: number;
};
export function station(
  index: number,
  focus: string,
  q?: Awaited<ReturnType<typeof coreClient.getQuestion>>,
): Stop {
  const letter = focus.match(/[a-z]/i)?.[0].toUpperCase() ?? "B";
  const count = Number(focus.match(/[1-5]/)?.[0] ?? 4);
  switch (index % 4) {
    case 0:
      return {
        kind: "letter",
        prompt: "Stop at station " + letter + "!",
        icons: [letter === "A" ? "B" : "A", letter],
        answer: 1,
        count: 0,
      };
    case 1:
      return {
        kind: "count",
        prompt: "Pick up " + count + " passengers!",
        icons: ["🧑‍🤝‍🧑", "🧑‍🤝‍🧑"],
        answer: 0,
        count,
      };
    case 2: {
      const yes = q?.choices.find((c) => c.value === q.answer),
        no = q?.choices.find((c) => c.value !== q.answer);
      if (
        q?.activityId === "rhyme_time" &&
        yes &&
        no &&
        [yes, no].every((c) => /\p{Extended_Pictographic}/u.test(c.label))
      ) {
        return {
          kind: "rhyme",
          prompt: q.prompt + " Left, " + yes.value + ". Right, " + no.value + ".",
          icons: [yes.label.split(" ")[0], no.label.split(" ")[0]],
          answer: -1,
          count: 0,
        };
      }
      return {
        kind: "rhyme",
        prompt: "Which station rhymes with cat? Hat or dog?",
        icons: ["🎩", "🐶"],
        answer: -1,
        count: 0,
      };
    }
    default:
      return {
        kind: "signal",
        prompt: "Red means stop. Green means go!",
        icons: ["🔴", "🟢"],
        answer: 1,
        count: 0,
      };
  }
}
const rhymes = [
  ["cat","hat","🎩"], ["bee","tree","🌳"], ["car","star","⭐"],
  ["dog","frog","🐸"], ["fish","dish","🍽️"],
];
const stations = tripPool(["letter","count","signal","rhyme"]).filter(item =>
  item.kind==="count" || item.count===1);

export function freshStation(index:number, focus:string, seen:string[]) {
  const base = station(index,focus);
  const options = stations.filter(item=>item.kind===base.kind);
  const focused = options.filter(item=>!seen.includes(item.key) &&
    ((base.kind==="letter" && focus.toLowerCase().includes(item.object[0])) ||
    (base.kind==="count" && focus.includes(String(item.count)))));
  const item = pick(focused.length ? focused : options,seen,1+index%2);
  const reverse = Math.random()<0.5;
  if (base.kind==="count") {
    base.count=item.count;
    base.icons=[item.icon,item.icon];
    base.prompt=`Pick up ${item.count} passengers at the ${item.object} stop!`;
  } else if (base.kind==="letter") {
    const letter=item.object[0].toUpperCase();
    base.icons=[letter==="A" ? "B":"A",letter];
    base.prompt=`Find ${letter} for ${item.object}!`;
  } else if (base.kind==="signal") {
    base.icons=["🔴"+item.icon, "🟢"+item.icon];
    base.prompt=`Which light lets the ${item.object} train go?`;
  } else {
    const valid = rhymes.filter(([word,match])=> ![word,match].includes(item.object)
      && !(word==="bee" && ["key","kiwi","ladybug","monkey"].includes(item.object))
      && !(word==="dog" && item.object==="log")
      && !(word==="car" && item.object==="jar"));
    const [word,match,icon] = valid[options.indexOf(item)%valid.length];
    base.icons=[icon,item.icon];
    const names=[match,item.object];
    if (reverse) names.reverse();
    base.prompt=`What rhymes with ${word}? ${names.join(" or ")}?`;
  }
  if (reverse) {
    base.icons.reverse();
    base.answer=-base.answer;
  }
  return {...base,key:item.key};
}

export const forks = [360, 1800];
export function offset(n: number) {
  const d = n - (n < 1000 ? forks[0] : forks[1]);
  return d <= 0 || d >= 120 ? 0 : 6 * Math.sin((Math.PI * d) / 120) ** 2;
}
export class Journey {
  distance = 0;
  index = 0;
  side = 0;
  boarded = 0;
  waiting = false;
  arrived = false;
  get fork() {
    return forks[this.index] ?? Infinity;
  }
  choose(side: number, stop: Stop) {
    if (!this.waiting || this.side || !side) return;
    if (stop.answer && side !== stop.answer) return "retry";
    this.side = side;
    return "chosen";
  }
  advance(delta: number) {
    if (this.arrived) return false;
    this.distance = Math.min(2880, this.distance + delta);
    if (!this.side && this.distance >= this.fork) {
      this.distance = this.fork;
      this.waiting = true;
    }
    if (this.distance >= this.fork + 60 && !this.arrived) {
      this.distance = this.fork + 60;
      this.arrived = true;
      return true;
    }
    return false;
  }
  board(stop: Stop) {
    if (this.arrived && this.boarded < stop.count) return ++this.boarded;
  }
  depart() {
    this.index++;
    this.waiting = false;
    this.arrived = false;
    this.side = 0;
    this.boarded = 0;
  }
}

export function trackX(n: number, side: number, from = side, crossover = -Infinity) {
  const blend = Math.max(0, Math.min(1, (n - crossover) / 32));
  return (2.4 + offset(n) * 0.6) * (from + (side - from) * blend * blend * (3 - 2 * blend));
}
