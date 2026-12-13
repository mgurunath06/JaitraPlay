import { blends, builderWords, letterItems, soundItems, nextWord } from "./pictureWords";
import { expect, it } from "vitest";
import { getAbcQuestion } from "./abcQuestions";
import { freshStation } from "../rail/journey";
import { clockRound, digitalTime } from "./clock";
import { gardenPool, recent, pick, toys, tripPool } from "./learning";
import { nextDeck, deckKey } from "./MemoryApp";

it.each(["letter_trace","count_drop","mimo_says","show_fingers"])(
  "keeps %s fresh for three days of eight short sessions", game => {
    const items = gardenPool(game);
    const history:string[] = [];
    expect(new Set(items.map(i=>i.key)).size).toBe(items.length);
    for (let day=0;day<3;day++) {
      for (let session=0;session<8;session++) {
        for (let step=0;step<10;step++) {
          const intro = game==="mimo_says" && history.length<8;
          const pool = intro ? items.filter(i=>i.kind===String(history.length)) : items;
          const item = pick(pool,history,step<5 ? 1:2);
          expect(history).not.toContain(item.key);
          if (!history.length) expect(item.level).toBe(1);
          history.unshift(item.key);
        }
      }
    }
    expect(new Set(history).size).toBe(240);
  },
);

it("uses the oldest eligible item only after exhausting the window",()=>{
  const pool = gardenPool("count_drop").slice(0,2);
  expect(pick(pool,[pool[1].key,pool[0].key],2)).toBe(pool[0]);
  expect(pick(pool,[pool[0].key],2)).toBe(pool[1]);
});

it("rotates station tasks, missions, counting stops and decks over three days",()=>{
  const rail:string[] = [], road:string[] = [], missions:string[] = [], memory:string[] = [];
  const tasks=tripPool(["wave","horn"]);
  const stops=tripPool(["toll","fuel"]);
  for(let i=0;i<240;i++) {
    const station = freshStation(i,"",rail);
    rail.unshift(station.key);
    if (station.kind==="count") expect(station.count).toBeGreaterThan(0);
    const stop = pick(stops.filter(s=>s.kind===(i%2 ? "fuel":"toll")),road,1+i%2);
    road.unshift(stop.key);
    missions.unshift(pick(tasks,missions,i%10<3 ? 1:2).key);
    memory.unshift(deckKey(nextDeck(4,memory)));
  }
  for (const list of [road,rail,missions,memory]) expect(new Set(list).size).toBe(240);
  expect(stops).toHaveLength(toys.length*10);
});

// T-022: 80 rounds per 20-minute day, with history carried across days.
it.each([["hours",12],["halves",24],["quarters",48],["five_minutes",144]] as const)(
  "exhausts %s before cycling", (level,size)=>{
    const seen:string[]=[];
    for(let i=0;i<240;i++){
      const key=digitalTime(clockRound(level,undefined,seen).time);
      expect(seen.slice(0,size-1)).not.toContain(key);
      seen.unshift(key);
    }
    expect(new Set(seen).size).toBe(size);
  });

it("covers every letter with pictures and rotates short builder words",()=>{
  for(const letter of "abcdefghijklmnopqrstuvwxyz") {
    const words = soundItems.filter(i=>i.kind===letter && i.icon).map(i=>i.object);
    expect(new Set(words).size).toBeGreaterThanOrEqual(5);
  }
  expect(blends.length).toBeGreaterThanOrEqual(40);
  expect(builderWords.length).toBeGreaterThanOrEqual(240);
  const seen:string[]=[];
  for(let i=0;i<240;i++){
    const {word,icon}=nextWord(seen);
    expect(icon).toBeTruthy();
    expect(seen).not.toContain(word);
    seen.unshift(word);
  }
});

it.each(["abc_sounds","abc_letters","abc_blend"])(
  "exhausts %s before cycling",async game=>{
    const size = game==="abc_blend" ? blends.length : game==='abc_sounds' ? soundItems.length : letterItems.length;
    const seen:string[]=[];
    for(let i=0;i<240;i++) {
      const q=await getAbcQuestion(game,{recentPrompts:[],previousPrompt:null,neededHint:false});
      const key=recent(game)[0];
      expect(key.split("/")[0]).toBe(q.answer);
      expect(seen.slice(0,size-1)).not.toContain(key);
      seen.unshift(key);
    }
    expect(new Set(seen).size).toBe(Math.min(size,240));
  });
