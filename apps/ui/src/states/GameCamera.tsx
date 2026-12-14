import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { camera } from "../road/camera";
import { GestureLog } from "../road/gestureLog";
import type { Sample } from "../road/drive";
import { readSettings } from "../setup/settings";
import { matches } from "./garden";

type Observe = (sample: Sample, time: number) => void;

export function GameCamera({ observe, model = "hands", game }: { observe: Observe; model?: "hands" | "face" | "pose"; game?: string }) {
  const [on, setOn] = useState(false);
  const latest = useRef(observe);
  useLayoutEffect(() => {
    latest.current = observe;
  });
  useEffect(() => {
    const diagnostics = new GestureLog();
    return camera(readSettings().cameraId, model === "pose", (s, t) => {
      diagnostics.sample(game ?? model, s, t);
      latest.current(s, t);
    }, setOn, undefined, model);
  }, [model, game]);
  return on ? <span aria-label="Camera on">🟢 📷</span> : null;
}

export function Thumbs({ answer, game }: { game: string; answer: (yes: boolean) => void }) {
  const hold = useRef({ value: "", since: 0, last: 0 });
  return (
    <div>
      👍 / 👎{" "}
      <GameCamera
        game={game}
        observe={(s, t) => {
          const value = matches(s, "Thumb_Up") ? "yes" : matches(s, "Thumb_Down") ? "no" : "";
          const h = hold.current;
          if (h.value !== value || t - h.last > 300) hold.current = { value, since: t, last: t };
          else {
            h.last = t;
            if (value && t - h.since >= 250) answer(value === "yes");
          }
        }}
      />
    </div>
  );
}
