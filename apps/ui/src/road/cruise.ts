import { answer, pick, recent, shown, tripPool, type Visit } from "../states/learning";
import { speakMimo } from "../components/mimo";
import type { sound } from "./sound";

export const traffic = Array.from({ length: 25 }, (_, i) => ({
  start: 100 + i * 91,
  lane: [0, -1, 1, -1, 0, 1][i % 6],
  kind: ["bus", "truck", "car", "bus"][i % 4],
}));
export const pickupLane = (d: number) => [0, -1, 1][Math.floor(d / 100) % 3];
export const gear = (v: number) => Math.min(6, Math.floor(v / 40) + 1);
export class Cruise {
  target = 0;
  speed = 0;
  lane = 0;
  x = 0;
  boost = 0;
  ready = 0;
  blink = 0;
  direction = 0;
  wave = 0;
  lights = false;
  hazard = false;
  party = false;
  fuel = 100;
  coins = 0;
  stars = 0;
  buses = 0;
  people = 0;
  lightPassed = false;
  stopped = false;
  cow = false;
  peak = 0;
  horn = 0;
  lastHorn = -Infinity;
  honks = 0;
  rewards = Number(localStorage.getItem("drive.rewards")) || 0;
  won = new Set<string>();
  mission = "";
  private tasks = tripPool(["wave","horn"]);
  private challenge?: {visit:Visit; action:string; remaining:number; icon:string};
  private rounds = 0;
  private goalVisits = new Map<string,Visit>();
  next = 0;
  badge = 0;
  trafficTime = 0;
  tollClosed = true;
  constructor(public rail = false) {}
  action(key: string, t: number) {
    const before = this.lane;
    switch (key) {
      case "go":
      case "pump":
        this.target = Math.min(220, this.target + (key === "go" ? 20 : 40));
        break;
      case "slow":
        this.target = Math.max(0, this.target - 20);
        this.boost = 0;
        break;
      case "stop":
        this.target = this.boost = 0;
        break;
      case "turbo":
        if (t < this.ready) return false;
        this.target = Math.min(220, gear(this.target) * 40);
        this.ready = t + 3500;
        this.boost = t + 1700;
        break;
      case "left":
      case "right":
        this.direction = key === "left" ? -1 : 1;
        this.lane = this.rail ? this.direction : Math.max(-1, Math.min(1, this.lane + this.direction));
        if (before !== this.lane) this.blink = t + 1300;
        break;
      case "lights":
        this.lights = !this.lights;
        break;
      case "party":
        this.party = !this.party;
        break;
      case "hazard":
        this.hazard = !this.hazard;
        break;
      case "wave":
        this.wave = t + 1800;
        break;
      case "tone":
        this.horn = (this.horn + 1) % Math.min(4, this.rewards + 1);
        break;
      case "horn":
        if (t - this.lastHorn < 700) return false;
        this.honks = t - this.lastHorn < 1800 ? this.honks + 1 : 1;
        this.lastHorn = t;
        if (this.honks === 3) speakMimo("Ha ha! Beep beep, Jaitra!");
    }
    const task = this.challenge;
    if (task && task.action===key) {
      task.remaining--;
      this.mission=task.icon+task.remaining;
      if (!task.remaining) {
        answer(task.visit,true);
        this.challenge=undefined;
        this.mission="⭐";
      }
    }
    return true;
  }
  advance(dt: number, t: number, limit = 220) {
    const target = Math.min(limit, this.target);
    const diff = target - this.speed;
    this.speed +=
      Math.sign(diff) *
      Math.min(
        Math.abs(diff),
        dt * (diff < 0 ? 105 : t < this.boost ? 98 : 32),
        Math.max(0.15, Math.abs(diff) * (1 - Math.exp(-dt * 5))),
      );
    this.x += (this.lane * 3.15 - this.x) * (1 - Math.exp(-dt * 6));
    this.fuel = Math.max(5, this.fuel - this.speed * dt * 0.003);
    this.trafficTime += dt * Math.min(1, this.speed / 60);
    for (const n of [100, 150, 220])
      if (this.speed >= n && this.peak < n)
        speakMimo(n === 220 ? "Two hundred and twenty! Top speed!" : n + "! Wow, so fast!");
    this.peak = Math.max(this.peak, this.speed);
    // Compress the speed range so even a first thumb gets to the sights.
    return 24 * Math.sqrt(this.speed / 220);
  }
  missions(t: number, town: boolean, quiet = false) {
    type Goal = [string, string, boolean];
    const goals: Goal[] = [
      ["🐮📣", "Honk at the cows!", this.cow],
      ...(town ? [["🔴✋", "Stop at the red light!", this.stopped] as Goal] : []),
      ["🏁200", "Reach two hundred!", this.peak >= 200],
      ...(this.rail
        ? [["🧑‍🤝‍🧑4", "Pick up four passengers!", this.people >= 4] as Goal]
        : [
            ["🚌3", "Overtake three buses!", this.buses >= 3] as Goal,
            ["⭐5", "Collect five stars!", this.stars >= 5] as Goal,
          ]),
    ];
    for (const [icon, , done] of goals)
      if (done && !this.won.has(icon)) {
        this.won.add(icon);
        answer(this.goalVisits.get(icon),true);
        this.badge = t + 2200;
        localStorage.setItem("drive.sticker." + icon, "yes");
        localStorage.setItem("drive.rewards", String(++this.rewards));
        if (!quiet)
          speakMimo(
            "Hooray! " +
              (this.rewards === 1
                ? "Electric express unlocked!"
                : this.rewards === 2
                  ? "Bullet train unlocked!"
                  : "New sticker!"),
          );
        this.next = t + 3500;
        this.mission = "";
        break;
      }
    if (!quiet && t >= this.next) {
      const game = this.rail ? "rail_missions" : "road_missions";
      const history = recent(game);
      const goal = goals.find(([icon])=>!this.won.has(icon) && !history.includes(icon)
        && !(icon==="🔴✋" && this.lightPassed));
      if (goal && this.rounds%2===0) {
        this.mission=goal[0];
        this.goalVisits.set(goal[0],shown(game,goal[0]));
        this.challenge=undefined;
        speakMimo(goal[1]);
        this.next=t+17500;
        this.rounds++;
        return;
      }
      const item = pick(this.tasks,history,this.rounds++<3 ? 1 : 2);
      const icon = item.icon+(item.kind==="wave" ? "👋" : "📣");
      this.challenge = {visit:shown(game,item.key),action:item.kind,remaining:item.count,icon};
      this.mission=icon+item.count;
      speakMimo(`${item.kind==="wave" ? "Wave" : "Honk"} ${item.count} times for the ${item.object}!`);
      this.next = t + 17500;
    }
  }
  snapshot(t: number) {
    return {
      speed: Math.round(this.speed),
      gear: gear(this.speed),
      fuel: this.fuel,
      nitro: Math.min(100, 100 - (this.ready - t) / 35),
      mission: t < this.badge ? "🏅✨" : this.mission,
      party: this.party,
      hazard: this.hazard,
      lights: this.lights,
      horn: this.rail ? [3, 1, 2, 0][this.horn] : this.horn,
      rewards: this.rewards,
      stars: this.stars,
      coins: this.coins,
      rain: rain(t),
      wipe: t < this.wave,
    };
  }
}
export const rain = (t: number) => t % 60000 > 44000;
export function feedback(
  c: Cruise,
  key: string,
  t: number,
  d: number,
  a: ReturnType<typeof sound>,
  echo: boolean,
) {
  if (!c.action(key, t)) return false;
  a.resume();
  if (key === "horn" || key === "tone") {
    if (key === "horn" && (d + 12) % 400 < 92) {
      c.cow = true;
      a.note(135, 0.5, 0.42, 0.7);
    }
    const tone = c.rail ? [3, 1, 2, 0][c.horn] : c.horn;
    if (!tone) a.horn(echo);
    else
      (tone === 1 ? [392, 494, 587, 784] : tone === 2 ? [196, 165, 146] : [660, 880]).forEach((n, i) =>
        a.note(n, i * 0.13, 0.45, 0.55),
      );
    if (echo && tone) a.note(660, 0.55, 0.22, 0.5);
    if ((d % 800 >= 145 && d % 800 <= 300) || (c.rail && d % 400 >= 290 && d % 400 < 365))
      a.note(330, 0.65, 0.5, 0.48);
  } else if (key === "left" || key === "right") {
    a.note(850, 0, 0.4, 0.09);
    a.note(590, 0.28, 0.4, 0.09);
  } else if (key === "turbo") a.whoosh();
  else a.note(key === "stop" ? 247 : key === "go" ? 330 : 587);
  return true;
}
