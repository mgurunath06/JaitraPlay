import { ActivePlay } from "../camera/ActivePlay";
import { coreFetch } from "../app/coreFetch";
import { learning } from "./learning";
import { places, playlist, stickers, type Sticker } from "./island";
import { readSettings } from "../setup/settings";
import "./island.css";
import { previewTone } from "../components/audio";
import { reactMimo, clearMimoAnswer, quietMimo, speakMimo } from "../components/mimo";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { GrownUpGate } from "./GrownUpGate";
import { readGrownUpSettings } from "./grownUpSettings";

import type { PlayableActivity } from "./PlayApp";
import { studioGames, miniGames, moveGames, detailGames, deskGames } from "./gameCatalog";

const Workshop = lazy(() => import("../road/Workshop").then(m => ({ default: m.Workshop })));
const Studio = lazy(() => import("../studio/Studio").then(m => ({ default: m.Studio })));
const GardenGame = lazy(() => import("./GardenGame").then(m => ({ default: m.GardenGame })));
const MoveGame = lazy(() => import("./MoveGame").then(m => ({ default: m.MoveGame })));
const DetailGame = lazy(() => import("./DetailGame").then(m => ({ default: m.DetailGame })));
const DeskGame = lazy(() => import("./DeskGame").then(m => ({ default: m.DeskGame })));
const LocoPilot = lazy(() => import('../locopilot/LocoPilot'));
const Express = lazy(() => import("../rail/Express").then(m => ({ default: m.Express })));
const RoadTrip = lazy(() => import("../road/RoadTrip").then(m => ({ default: m.RoadTrip })));
const IslandScene = lazy(() => import("./IslandScene").then(m => ({ default: m.IslandScene })));
const PlayApp = lazy(() => import("./PlayApp").then(m => ({ default: m.PlayApp })));
const ClockApp = lazy(() => import("./ClockApp").then(m => ({ default: m.ClockApp })));
const StorybookApp = lazy(() => import("./StorybookApp").then(m => ({ default: m.StorybookApp })));
const MemoryApp = lazy(() => import("./MemoryApp").then(m => ({ default: m.MemoryApp })));
const LettersWorld = lazy(() => import("./LettersWorld").then(m => ({ default: m.LettersWorld })));

// Serialize focus changes across quick exits, remounts and the next game.
let focusQueue = Promise.resolve();
function setGameFocus(active: boolean) {
  focusQueue = focusQueue.then(async () => {
    if (window.jaitra?.gameFocus) await window.jaitra.gameFocus(active);
    else await coreFetch("/api/v1/game-focus?active=" + active, { method: "POST" });
  }).catch(() => undefined); // Games also work when the core is offline.
  return focusQueue;
}

interface Activity extends PlayableActivity {
  activityId: string;
  title: string;
  description: string;
  icon: string;
  availability: "AVAILABLE" | "COMING_SOON";
}

const LETTER_IDS = new Set(["air_writing", "body_letters", "sound_hunt", "co_reading", "two_letter_words", "letter_labels", "word_cards"]);
const ABC_ACTIVITY: Activity = { activityId: "abc_play", title: "ABC Play", description: "Find letters, hear sounds and build words.", icon: "🔤", availability: "AVAILABLE" };
const signs: Record<string, string> = {
  letters: "🔤", numbers: "🔢", guessing: "🧩", stories: "📖", move: "⚽", studio: "🎨", rail: "🚂",
};

function Trail({ total }: { total: number }) {
  const goal = total < 3 ? 3 : 6;
  return <span className="sticker-trail" role="img" aria-label={total >= 6 ? "All prizes unlocked" : goal - total + (goal - total === 1 ? " sticker" : " stickers") + " to next prize"}>
    {[goal - 2, goal - 1, goal].map(n => <span key={n}>{total >= n ? "⭐" : "☆"}</span>)}
    {goal === 3 ? "🚩" : "🚙"}
  </span>;
}

export function Hub({ activities, voiceAvailable = false, onPlayingChange, onStoryReadingChange, homeRequest }: { activities: Activity[]; voiceAvailable?: boolean; onPlayingChange: (playing: boolean) => void; onStoryReadingChange?: (reading: boolean) => void; homeRequest: number }) {
  const [selected, setSelected] = useState<Activity | null>(null);
  const playing = !!selected;
  const pauseModel = playing && selected.activityId !== "build_story";
  const [gameReady, setGameReady] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.all([setGameFocus(pauseModel), playing ? learning().catch(() => {}) : undefined]).then(() => {
      if (current) setGameReady(playing);
    });
    return () => {
      current = false;
      if (playing) {
        setGameReady(false);
        void setGameFocus(false);
      }
    };
  }, [playing, pauseModel]);
  const [grownUpSettings, setGrownUpSettings] = useState(readGrownUpSettings);
  const lastSpoken = useRef({ id: "", time: 0 });
  const letterActivities = activities.filter(activity => LETTER_IDS.has(activity.activityId));
  const [place, visit] = useState("");

  const landing = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);
  function travel(index: number) {
    clearTimeout(landing.current);
    const p = open[index];
    speakMimo(p.id === "rail" ? "Road and Rail Town! Drive, wash your car, build a track, or tap the moon for a night ride!" : p.title);
    if (setup.reducedMotion || !window.WebGL2RenderingContext) visit(p.id);
    else landing.current = window.setTimeout(() => visit(p.id), 550);
  }
  const [book, setBook] = useState<Sticker[]>([]);
  const [offline, setOffline] = useState(false);
  const [adventure, setAdventure] = useState(false);
  const [trip, setTrip] = useState<Activity[]>([]);
  const [bonuses, setBonuses] = useState(0);
  const [earned, setEarned] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const retry = useRef<number | undefined>(undefined);
  const [setup, setSetup] = useState(readSettings);
  const [day, setDay] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const version = useRef(0);
  useEffect(() => {
    const refresh = () => setSetup(readSettings());
    const tick = window.setInterval(() => setDay(new Date().toLocaleDateString("sv-SE")), 60000);
    window.addEventListener("jaitra:settings-changed", refresh);
    return () => { clearInterval(tick); window.removeEventListener("jaitra:settings-changed", refresh); };
  }, []);
  function sync(id?: string) {
    clearTimeout(retry.current);
    const request = ++version.current;
    if (id) setSaveFailed(false);
    void stickers(id).then(data => {
      if (request === version.current) { setBook(data); setOffline(false); }
    }).catch(() => {
      if (request !== version.current) return;
      setOffline(true);
      // A timed-out POST may already have committed. Only replay reads.
      if (id) setSaveFailed(true);
      retry.current = window.setTimeout(() => sync(), 2500);
    });
  }
  useEffect(() => {
    sync();
    return () => { version.current++; clearTimeout(retry.current); };
  }, [day]);
  useEffect(() => {
    if (!selected) return;
    const complete = (event: Event) => {
      sync(selected.activityId);
      if (event.type === "jaitra:active-bonus") setBonuses(count => count + 1);
      else setEarned(count => count + 1);
      reactMimo("correct");
      if (window.AudioContext) previewTone();
    };
    window.addEventListener("jaitra:round-complete", complete);
    window.addEventListener("jaitra:active-bonus", complete);
    return () => {
      window.removeEventListener("jaitra:round-complete", complete);
      window.removeEventListener("jaitra:active-bonus", complete);
    };
  }, [selected]);
  const total = book.reduce((n, item) => n + item.amount, 0);
  const catalog: Activity[] = letterActivities.length ? [...activities, ABC_ACTIVITY] : [...activities];
  for (const [activityId, title, icon] of [["wash","Car Wash","🧽"],["builder","Build a Track","🛤️"],["night","Night Drive","🌙"]])
    catalog.push({ activityId, title, icon, description:"", availability:"AVAILABLE" });
  catalog.push({ activityId:"road_trip", title:"GO!", icon:"🚙", description:"", availability:"AVAILABLE" });
  catalog.push({ activityId:"locopilot", title:"Jaitra Loco Pilot", icon:"🚄", description:"Build your train", availability:"AVAILABLE" });
  catalog.push({ activityId:"jaitra_express", title:"Jaitra Express", icon:"🚂", description:"", availability:"AVAILABLE" });
  catalog.push({activityId:"thumbs_quiz", title:"Thumbs Quiz", icon:"👍", description:"", availability:"AVAILABLE"});
  catalog.push(...miniGames, ...studioGames, ...deskGames, ...moveGames, ...detailGames);
  const sections = places.map(p => ({ ...p, activities: catalog.filter(a => p.games.includes(a.activityId)) }));
  function visible(a: Activity) {
    if (grownUpSettings.hiddenGames.includes(a.activityId)) return false;
    if (!LETTER_IDS.has(a.activityId)) return true;
    return ["letter_labels", "word_cards"].includes(a.activityId) ? grownUpSettings.physicalLetters : grownUpSettings.advancedInput;
  }
  const open = sections.filter(p => !grownUpSettings.hiddenSections.includes(p.id))
    .map(p => ({ ...p, activities: p.activities.filter(visible) }));
  const current = open.find(p => p.id === place);
  const eligible = open.flatMap(p => p.activities).filter(a => !a.requiresRoomMode && a.availability === "AVAILABLE");
  const today = playlist(eligible.map(a => a.activityId), book, setup.weeklyFocus ?? "", day)
    .map(id => eligible.find(a => a.activityId === id)!);
  const announce = (activity: Activity) => {
    const now = Date.now();
    if (lastSpoken.current.id === activity.activityId && now - lastSpoken.current.time < 900) return;
    lastSpoken.current = { id: activity.activityId, time: now };
    speakMimo(activity.activityId === "road_trip" ? "Road Trip" : activity.title);
  };
  function home() {
    clearTimeout(landing.current); quietMimo(); clearMimoAnswer(); setSelected(null); setAdventure(false); setTrip([]); setEarned(0); setBonuses(0); visit("");
  }
  function start(list: Activity[]) {
    clearTimeout(landing.current); clearMimoAnswer(); announce(list[0]); setTrip(list.slice(1)); setSelected(list[0]); setEarned(0); setBonuses(0);
  }
  useEffect(() => { onPlayingChange(Boolean(selected || place)); return () => onPlayingChange(false); }, [selected, place, onPlayingChange]);
  useEffect(home, [homeRequest]);
  function game(a: Activity) {
    if (!gameReady && (window.jaitra?.learning || miniGames.some(g=>g.activityId===a.activityId) ||
        ["locopilot","road_trip","jaitra_express","night","wash","builder"].includes(a.activityId))) return <p>Getting ready...</p>;
    if (detailGames.some(g => g.activityId === a.activityId)) return <DetailGame key={a.activityId} id={a.activityId} home={home} />;
    if (moveGames.some(g => g.activityId === a.activityId)) return <MoveGame key={a.activityId} id={a.activityId} home={home} />;
    if (deskGames.some(g => g.activityId === a.activityId)) return <DeskGame key={a.activityId} id={a.activityId} home={home} />;
    if (studioGames.some(g => g.activityId === a.activityId)) return <Studio key={a.activityId} id={a.activityId} home={home} />;
    if (miniGames.some(g => g.activityId === a.activityId)) return <GardenGame key={a.activityId} id={a.activityId} home={home} />;
    if (a.activityId === "locopilot") return <LocoPilot home={home} />;
    if (a.activityId === "jaitra_express") return <Express unlocked={total >= 6} home={home} />;
    if (a.activityId === "wash" || a.activityId === "builder") return <Workshop wash={a.activityId === "wash"} home={home} unlocked={total >= 6} />;
    if (a.activityId === "night") return <RoadTrip night unlocked={total >= 6} home={home} />;
    if (a.activityId === "road_trip") return <RoadTrip unlocked={total >= 6} home={home} />;
    if (a.activityId === "abc_play" || LETTER_IDS.has(a.activityId)) {
      return <LettersWorld key={a.activityId} initial={a.activityId === "abc_play" ? undefined : a.activityId} activities={a.activityId === "abc_play" ? [] : [a]} settings={grownUpSettings} voiceAvailable={voiceAvailable} onBack={home} />;
    }
    if (a.activityId === "tell_time") return <ClockApp voiceAvailable={voiceAvailable} onBack={home} />;
    if (a.activityId === "storybook") return <StorybookApp voiceAvailable={voiceAvailable} onReadingChange={onStoryReadingChange} onBack={home} />;
    if (a.activityId === "memory_cards") return <MemoryApp onBack={home} />;
    return <PlayApp key={a.activityId} voiceAvailable={voiceAvailable} activity={a} onBack={home} />;
  }
  function openBook() {
    home();
    visit("book");
    sync();
  }
  const hidden = !!(place || selected);
  return <>
    <section className="island" hidden={hidden} data-still={!!setup.reducedMotion}>
      <header><h1>Mimo’s Island</h1>
        <Trail total={total} />
        <button className="book-entry" onClick={openBook}>📖 Sticker book</button>
        <GrownUpGate settings={grownUpSettings} onChange={setGrownUpSettings} sections={sections.filter(p => p.games.length).map(p => ({ id: p.id, title: p.title, activities: p.activities.map(a => ({ id: a.activityId, title: a.title })) }))} />
      </header>
      <div className="sea">
        <Suspense fallback={null}><IslandScene paused={hidden} reduced={!!setup.reducedMotion} decorated={total >= 3} /></Suspense>
        <div className="island-friends" aria-hidden="true"><i>🐢</i><i>🐬</i><i>🦆</i></div>
        {open.map((p, index) => <button key={p.id} className="landmark" style={{ left: p.x + "%", top: p.y + "%" }}
          aria-label={p.title} onClick={() => travel(index)}>
          <span><b>{signs[p.id]}</b>{p.title}</span></button>)}
      </div>
      <footer><div><strong>Today with Mimo</strong><br />{today.map(a => a.title).join(" · ")}</div>
        {!!today.length && <button onClick={() => { setAdventure(true); start(today); }}>▶ Play today’s adventure</button>}
      </footer>
    </section>
    {selected && gameReady && setup.activePlay !== false && <ActivePlay key={selected.activityId} settings={setup} />}
    {selected ? <Suspense fallback={<p role="status">Loading?</p>}>{game(selected)}</Suspense> : place && <section className="panel destination" data-place={place} data-still={!!setup.reducedMotion}>
      <button className="back-button game-back" onClick={home}>← Exit to home</button>
      <h1>{current?.title ?? "Sticker book"}</h1>
      {place === "book" ? <>
        {offline && <p role="status">Reconnecting to your sticker book… <button onClick={() => sync()}>Try again</button></p>}
        <Trail total={total} />
        {!total && <p>🎮 → ⭐ Finish a round to collect your first sticker!</p>}
        {total >= 3 && <p>🚩 Island flags unlocked!</p>}
        {total >= 6 && <p>🚙 Ocean blue unlocked for Road & Rail Town!</p>}
        <div className="sticker-pages">{book.map(item => {
          const a = catalog.find(a => a.activityId === item.activity);
          return Array.from({ length: item.amount }, (_, i) =>
            <span className="stamp" key={item.activity + i} title={a?.title}>{a?.icon ?? "⭐"}</span>);
        })}</div>
      </> : !current?.activities.length ? <p className="soon-island">
        A grown-up can turn on more games in settings.
      </p> : <div className="island-cards">{current.activities.map(a => {
        const available = a.availability === "AVAILABLE";
        if (place === "rail") {
          const title = a.activityId === "road_trip" ? "Road Trip" : a.title;
          return <button className="travel-card" key={a.activityId} disabled={!available}
            onFocus={() => announce(a)} onPointerEnter={() => announce(a)} onClick={() => start([a])}>
            <b>{a.icon}</b>{title}
          </button>;
        }
        const mic = !detailGames.some(g => g.activityId === a.activityId) && !moveGames.some(g => g.activityId === a.activityId) && !deskGames.some(g => g.activityId === a.activityId) && !studioGames.some(g => g.activityId === a.activityId) && voiceAvailable && !miniGames.some(g => g.activityId === a.activityId) && !["locopilot", "memory_cards", "air_writing", "body_letters", "word_cards", "letter_labels", "abc_play"].includes(a.activityId);
        return <button key={a.activityId} className="activity-card" disabled={!available}
          aria-label={a.title + (available ? ", available" : ", coming soon")}
          onPointerEnter={() => announce(a)} onFocus={() => announce(a)} onClick={() => start([a])}>
          <b>{a.icon}</b><strong>{a.title}</strong><small>{a.description}</small>
          <span>{a.requiresRoomMode ? "🧍" : "🖱️"}{["air_writing", "body_letters", "balloon_pop", "picture_guess", "riddle_guess"].includes(a.activityId) && " ✋"}{mic && " 🎤"}</span>
        </button>;
      })}</div>}
    </section>}
    {selected && earned + bonuses > 0 && <aside className="island-reward" data-still={!!setup.reducedMotion} aria-live="polite">
      <button aria-label="Sticker book" onClick={openBook}>📖
        <span className="prize" key={earned + bonuses} aria-hidden="true">{selected.icon || "⭐"}</span>
      </button>
      <Trail total={total} />
      {saveFailed && <small>Sticker save unconfirmed</small>}
      {earned > 0 && adventure && !trip.length && <button onClick={home}>Adventure complete! Back to Mimo’s Island</button>}
      {earned > 0 && !!trip.length && <button onClick={() => start(trip)}>Next stop · {trip[0].title} →</button>}
    </aside>}
  </>;
}
