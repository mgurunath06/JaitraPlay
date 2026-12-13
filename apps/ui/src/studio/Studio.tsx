import { useEffect, useState } from "react";
import { speakMimo } from "../components/mimo";
import { readSettings } from "../setup/settings";
import { Book } from "./Book";
import { Pads } from "./Pads";
import "./studio.css";

export const studioGames = [
  ["colouring_book", "Colouring Book", "🎨"],
  ["music_pads", "Music Pads", "🥁"],
].map(([activityId, title, icon]) => ({
  activityId,
  title,
  icon,
  description: "",
  availability: "AVAILABLE" as const,
}));
export function Studio({ id, home }: { id: string; home: () => void }) {
  const [demo, show] = useState(true),
    [celebrate, cheer] = useState(false);
  const [rest, pause] = useState(false);
  const music = id === "music_pads";
  useEffect(() => {
    const intro = setTimeout(() => show(false), 4600);
    const end = setTimeout(() => {
      if ((readSettings().roadMinutes ?? 15) < 3) return;
      cheer(true);
      speakMimo(
        music ? "Lovely music! Tap the house or play some more." : "What a picture! Tap the disk to save it.",
      );
    }, 150000);
    const limit = setTimeout(
      () => {
        pause(true);
        speakMimo("Time for a little rest. Tap the house when you're ready.");
      },
      (readSettings().roadMinutes ?? 15) * 60000,
    );
    return () => {
      clearTimeout(intro);
      clearTimeout(end);
      clearTimeout(limit);
    };
  }, [music]);
  return (
    <section className="studio" data-still={!!readSettings().reducedMotion} onPointerDown={() => show(false)}>
      <button className="studio-home" aria-label="Home" onClick={home}>
        🏡
      </button>
      {music ? rest ? null : <Pads /> : <Book rest={rest} />}
      {music && rest && (
        <div className="studio-menu studio-row">
          🌙
          <button aria-label="Go home" onClick={home}>
            🏡
          </button>
        </div>
      )}
      {demo && <span className="studio-demo">👆</span>}
      {celebrate && <span className="studio-star">🌟</span>}
    </section>
  );
}
