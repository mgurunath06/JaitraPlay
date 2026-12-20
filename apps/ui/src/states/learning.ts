import { coreFetch } from "../app/coreFetch";
export interface Summary {
  fresh: number;
  rate: number;
  history: Record<string, string[]>;
}
export interface Visit {
  game: string;
  signature: string;
  token: string;
  correct?: boolean;
}

let history: Summary["history"] = {};
let writes = Promise.resolve();

export function flushLearning() {
  return writes;
}

function save(visit:Visit) {
  // Keep the first attempt and flush pending visits before reload or reset.
  const snapshot = {...visit};
  writes = writes.then(async () => { await learning("POST",snapshot); }).catch(() => {});
}
export async function learning(method = "GET", visit?: Visit): Promise<Summary> {
  if (method!=="POST") await writes;
  let result;
  if (window.jaitra?.learning) result = await window.jaitra.learning(method, visit);
  else {
    const response = await coreFetch("/api/v1/learning", {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(visit),
    });
    if (!response.ok) throw Error("Learning unavailable");
    result = await response.json() as Summary;
  }
  if (result?.history) history = result.history;
  return result;
}

export function recent(game: string) {
  return history[game] ?? [];
}

export function shown(game: string, signature: string): Visit {
  const visit = {game, signature, token: crypto.randomUUID()};
  (history[game] ??= []).unshift(signature);
  save(visit);
  return visit;
}

export function answer(visit: Visit | undefined, correct: boolean) {
  if (!visit || visit.correct !== undefined) return;
  visit.correct = correct;
  save(visit);
}

export function pick<T extends {key:string; kind:string; object:string; level:number}>(
  items: T[], seen: string[], level: number,
) {
  const used = new Set(seen);
  const last = items.find(item => item.key === seen[0]) ?? {kind:"",object:seen[0]?.split("/")[1]};
  const available = items.filter(item => !used.has(item.key));
  if (!available.length) {
    return items.reduce((a,b) => seen.indexOf(a.key) > seen.indexOf(b.key) ? a : b);
  }
  const easy = available.filter(item => item.level <= level);
  const choices = easy.length ? easy : available;
  const varied = choices.filter(item => item.kind !== last?.kind && item.object !== last?.object);
  const other = choices.filter(item => item.object !== last?.object);
  const alternate = available.filter(item=>item.kind!==last.kind && item.object!==last.object);
  const pool = varied.length ? varied : alternate.length ? alternate : other.length ? other : choices;
  return pool[Math.floor(Math.random()*pool.length)];
}

const words = [
  "acorn🌰 apple🍎 ant🐜 avocado🥑 airplane✈ anchor⚓",
  "butterfly🦋 bus🚌 ball⚽ bear🐻 bee🐝 banana🍌",
  "camel🐪 cat🐱 car🚗 cake🎂 cow🐮 crab🦀",
  "dinosaur🦕 dog🐶 duck🦆 drum🥁 dolphin🐬 donut🍩",
  "egg🥚 elephant🐘 eagle🦅 ear👂 envelope✉",
  "flamingo🦩 fish🐟 frog🐸 flower🌻 fox🦊 fire🔥",
  "grapes🍇 guitar🎸 giraffe🦒 goat🐐 gift🎁 gorilla🦍",
  "hat🎩 house🏠 heart❤️ horse🐴 helicopter🚁",
  "ice🧊 insect🐛 island🏝 ice-cream🍦",
  "juice🧃 jellyfish🪼 jeans👖 jar🫙 joystick🕹",
  "key🔑 kite🪁 kiwi🥝 koala🐨 kangaroo🦘",
  "ladybug🐞 lion🦁 leaf🍃 lemon🍋 log🪵 lollipop🍭",
  "moon🌙 monkey🐵 mouse🐭 mango🥭 melon🍈",
  "nose👃 nest🪺 nut🥜 notebook📓 noodles🍜",
  "orange🍊 owl🦉 octopus🐙 onion🧅 otter🦦",
  "panda🐼 pear🍐 pig🐷 penguin🐧 pizza🍕 peach🍑",
  "queen👸 question❓",
  "rabbit🐰 rocket🚀 rainbow🌈 ring💍 robot🤖",
  "sandwich🥪 sun☀ star⭐ snail🐌 snake🐍 strawberry🍓",
  "train🚂 turtle🐢 tree🌳 taco🌮 tiger🐯 tomato🍅",
  "umbrella☂ unicorn🦄 up⬆",
  "violin🎻 volcano🌋 van🚐",
  "whale🐳 watch⌚ watermelon🍉 wolf🐺",
  "x-ray🩻",
  "yarn🧶 yellow🟡 yo-yo🪀",
  "zebra🦓 zoo🦒 zip🤐",
].flatMap(line => line.split(" ")).map(entry => {
  const word = entry.match(/^[a-z-]+/)![0];
  return {word, icon:entry.slice(word.length)};
});
export const toys = words.filter(({word}) => !["up","yellow","question","zoo","zip"].includes(word));

export function gardenPool(game:string) {
  const trace = game==="letter_trace", says = game==="mimo_says";
  const items = (trace ? words : toys).flatMap(({word,icon}) => {
    const letter = word[0];
    return Array.from({length:trace ? 2 : says ? 8 : 10}, (_,i) => {
      const kind = trace ? (i ? letter : letter.toUpperCase()) : String(says ? i : i+1);
      return {key:kind+"/"+word,kind,object:word,icon,level:trace ? i+1 : says ? 1 : 1+Math.floor(i/5)};
    });
  });
  if (game==="show_fingers") items.push({key:"zero",kind:"0",object:"none",icon:"",level:1});
  return items;
}

export function tripPool(actions: string[]) {
  return toys.flatMap(({word,icon}) => actions.flatMap(action =>
    Array.from({length:5}, (_,i)=>({
      key:[action,word,i+1].join("/"), kind:action, object:word, icon,
      level:i<3 ? 1 : 2, count:i+1,
    }))));
}
