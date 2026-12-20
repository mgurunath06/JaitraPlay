import { coreFetch } from "../app/coreFetch";
import { useEffect, useState } from "react";
import { coreClient } from "../app/coreClient";
import { speakMimo } from "../components/mimo";
import { completeRound } from "./island";

const choices = [
  [["car","🚗"], ["train","🚂"], ["puppy","🐶"], ["Jaitra","🧒"]],
  [["garden","🌷"], ["beach","🏖️"], ["farm","🚜"]],
  [["rabbit","🐰"], ["duck","🦆"], ["bear","🐻"]],
];
const prompts = ["Pick your hero!", "Where shall we go?", "Choose a friend!", "Let's make your book!"];

async function write([hero, place, friend]: string[]) {
  const who = hero === "Jaitra" ? hero : "The little " + hero;
  const fallback = [
    who + " went to the " + place + ". A little " + friend + " was waiting there with two shiny spoons.",
    "Ting, ting! The " + friend + " tapped the spoons together. A tiny bird sang the very same tune.",
    who + " heard a soft dum, dum. A raindrop bounced on a big green leaf. What a funny little drum!",
    "The " + friend + " held the leaf out in the rain. Dum, dum, ting! Now the bird had a band.",
    who + " sang along. La la la! All across the " + place + ", little voices joined in. Even the rain sang along.",
    "Out came the sun. The " + friend + " gave a bow. The two friends hummed their new song all the way home.",
  ];
  try {
    const body = { hero, place, friend };
    const pages: string[] = window.jaitra ? await window.jaitra.buildStory?.(body) ?? [] :
      await (await coreFetch("/api/v1/build-story", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body) }, 25000)).json();
    if (pages.length === 6 && pages.every(p => typeof p === "string")) return pages;
  } catch { /* The local shelf works without the model or core. */ }
  return fallback;
}

function Picture({ book, page, icons }: { book?: string; page: number; icons: string[] }) {
  const [url, show] = useState("");
  useEffect(() => {
    if (!book) return;
    let active = true;
    void coreClient.getStorybookImage(book, page + 1).then(src => {
      if (active) show(src);
    }).catch(() => {});
    return () => { active = false; };
  }, [book, page]);
  return <div className="detail-art">
    {url ? <img src={url} alt="" onError={() => show("")} /> : <div>{icons[1]}{["🥄","🐦","🍃","🌧️","🎵","🌞"][page]}</div>}
    <b>{icons[0]}{icons[2]}</b>
  </div>;
}

export function BuildStory() {
  const [picked, choose] = useState<string[][]>([]);
  const [pages, open] = useState<string[]>([]);
  const [book, illustrate] = useState<string>();
  const [page, turn] = useState(0);
  const icons = picked.map(item => item[1]);
  const [repeat, replay] = useState(0);
  const line = pages[page] ?? prompts[picked.length];
  useEffect(() => {
    if (picked.length !== 3) return;
    let active = true;
    const names = picked.map(item => item[0]);
    void write(names).then(result => { if (active) open(result); });
    void coreClient.listStorybooks().then(books => {
      const ready = books.filter(b => b.completedPages >= 6);
      const match = ready.find(b => names.some(n => (b.topic + b.title).toLowerCase().includes(n.toLowerCase())));
      if (active) illustrate((match ?? ready[0])?.storyId);
    }).catch(() => {});
    return () => { active = false; };
  }, [picked]);
  useEffect(() => {
    if (page === 6) { completeRound(); speakMimo("The end! A story sticker for Jaitra!"); return; }
    speakMimo(line);
    if (!pages.length) return;
    const timer = setTimeout(() => turn(page + 1), Math.max(17000, line.split(" ").length * 750));
    return () => clearTimeout(timer);
  }, [line, page, pages, repeat]);
  if (page === 6) return <button data-update-break aria-label="Again" onClick={() => {
    turn(0); open([]); choose([]); illustrate(undefined);
  }}>🌟 🔄</button>;
  if (!pages.length) return <>
    <div>{icons.join("")} {["🦸","🗺️","🤝","📖"][picked.length]}</div>
    <div className="detail-options">{choices[picked.length]?.map(item =>
      <button key={item[0]} aria-label={item[0]} onClick={() => choose([...picked,item])}>
        {item[1]}<small>{item[0]}</small>
      </button>)}</div>
  </>;
  return <>
    <Picture key={page} book={book} page={page} icons={icons} />
    <p>{line}</p>
    <button aria-label="Listen again" onClick={() => replay(repeat + 1)}>🔊</button>
    {" " + "●".repeat(page+1) + "○".repeat(5-page) + " "}
    <button aria-label="Next" onClick={() => turn(page + 1)}>➡️</button>
  </>;
}
